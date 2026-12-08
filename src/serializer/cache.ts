import { ByteReader, ByteWriter } from "./byte_writer_reader";
import { PRIM_SHAPES, Shape } from "./common";
import { makeShapeInferencer } from "./infer_shape";
import { makeReaderContext } from "./reader";
import { HashFn, makeWriterContext } from "./writer";
import { Batch, makeBatch } from "./batch";

export type FetchFn = (hash: Uint8Array) => Promise<{buf: Uint8Array, rc: number, deps: Set<string>}>;
export type PutFn =  (batch: Batch) => Promise<void>;

export function makeCachedStore(hashFn: HashFn, fetch: FetchFn, put: PutFn) {
  const cachedInferShape = makeShapeInferencer(inferShape => makeWeakCache(inferShape, "shape-cache"));
  const newBatch = (batch: Batch) => makeWriterContext(cachedInferShape, makeWriter => {
    const fn = makeWeakCache((value: unknown) => makeWeakCache((shape: Shape) => {
      const w = new ByteWriter(65536);
      const write = makeWriter(w);
      const deps = write(value, shape);
      const buf = w.buf.slice(0, w.pos);
      const hash = hashFn.fn(buf);
      batch.pin(hash.toHex(), buf, deps);
      return [hash, buf.byteLength] as const;
    }), "write-cache");
    // writeRoot function:
    return (value: unknown, shape: Shape) => {
      const res = fn(value)(shape);
      return res;
    }
  });
  const readRoot = makeReaderContext(hashFn.len, makeReader => {
    const fn = makeWeakCache((hash: Uint8Array) => makeWeakCache(async (shape: Shape) => {
      const {buf} = await fetch(hash);
      const r = new ByteReader(buf);
      const read = makeReader(r);
      return read(shape);
    }), "read-cache");
    return (buf: Uint8Array, shape: Shape) => {
      return fn(buf)(shape);
    }
  });

  const pin = (value: unknown) => {
    const batch = makeBatch();
    const writeRoot = newBatch(batch);
    const [hash] = writeRoot(value, PRIM_SHAPES.ANY);
    put(batch);
    return hash;
  }
  const unpin = async (hash: Uint8Array) => {
    const {buf, deps} = await fetch(hash);
    const batch = makeBatch();
    batch.pin(hash.toHex(), buf, deps, -1);
    put(batch);
  }
  const get = (hash: Uint8Array) => {
    return readRoot(hash, PRIM_SHAPES.ANY);
  }
  return {pin, unpin, get};
}

function makeWeakCache<I,O>(fn: (value: I) => O, debug = "", cache = new WeakMap<object, O>()) {
  let numHits = 0;
  return (value: I) => {
    if (typeof value === 'object' && value !== null) {
      // we can only cache objects in a WeakMap
      const found = cache.get(value);
      if (found) {
        numHits++;
        // console.debug(debug, 'hits:', numHits);
        return found;
      }
      const result = fn(value);
      cache.set(value, result);
      return result;
    }
    return fn(value);
  }
}
