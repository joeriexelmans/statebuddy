import { Batch, makeBatch } from "./batch";
import { ByteReader, ByteWriter } from "./byte_writer_reader";
import { ANY, ReadShapeInfo, Shape, WriteShapeInfo } from "./common";
import { makeShapeInferencer } from "./infer_shape";
import { makeReaderContext } from "./reader";
import { Deps, HashFn, makeShapeWriter, makeWriterContext, WriteRootOutput } from "./writer";

export type StoreItem = {
  bf: Uint8Array<ArrayBuffer>, // data buffer
  dp: Set<string>, // dependencies
  rc: number, // reference count
};

export type FetchFn = (hash: Uint8Array) => Promise<StoreItem>;
export type PutFn =  (batch: Batch) => Promise<void>;

export function makeCachedStore(hashFn: HashFn, fetch: FetchFn, put: PutFn) {
  // our high-level 'pin' and 'get' functions always write JS objects with type "any".
  // we pre-compute the "any" ShapeInfo object.
  const any_w = new ByteWriter(32);
  makeShapeWriter(any_w).writeShape(ANY);
  const any_buf = any_w.buf.slice(0, any_w.pos);
  const any_hash = hashFn.fn(any_buf);
  const READ_ANY: ReadShapeInfo = {
    shape: ANY,
    hash: any_hash,
  }

  // we memoize the 'Shape' of each value.
  const cachedInferShape = makeShapeInferencer(inferShape => wrapWeakCache(inferShape));

  const writeCache = new WeakMap<object,WeakMap<object,WriteRootOutput>>();
  const readCache = new WeakValueCache<unknown>();

  let writeHits = 0;
  let writeMisses = 0;
  const writerContext = makeWriterContext(cachedInferShape);
  const newWriteBatch = (batch: Batch) => {
    const writeRoot = writerContext(bindToByteWriter => {
      return (value: unknown, shape: Shape<WriteShapeInfo>) => {
        let found = writeCache.get(value as object);
        if (found !== undefined) {
          const foundAgain = found.get(shape);
          if (foundAgain !== undefined) {
            writeHits++;
            const [hash, buf, deps] = foundAgain;
            batch.pin(hash.toHex(), buf, deps);
            return [hash, buf, deps];
          }
        }
        writeMisses++;
        
        // every time writeRoot is called, we create a new ByteWriter
        // (because we're creating a new chunk that will be put in the store)
        const w = new ByteWriter(65536);
        const write = bindToByteWriter(w);
        const deps = write(value, shape);
        const buf = w.buf.slice(0, w.pos);
        const hash = hashFn.fn(buf);
        batch.pin(hash.toHex(), buf, deps);
        if (typeof value === 'object' && value !== null) {
          if (!found) {
            found = new WeakMap();
          }
          found.set(shape, [hash, buf, deps]);
          writeCache.set(value, found);
        }
        return [hash, buf, deps] as const;
      }
    });
    return writeRoot;
  }

  // cached read-function
  let readHits = 0;
  let readMisses = 0;
  const readRoot = makeReaderContext(hashFn, makeReader => {
    return async (hash: Uint8Array, shape: ReadShapeInfo) => {
      // this is actually 10x faster than String.fromCharCode(...)
      const key = hash.toHex() + shape.hash.toHex();
      const found = readCache.get(key);
      if (found) {
        readHits++;
        return found;
      }
      readMisses++;
      const {bf} = await fetch(hash);
      const r = new ByteReader(bf);
      const read = makeReader(r);
      const result = await read(shape.shape);
      readCache.set(key, result);
      return result;
    }
  });

  const pin = (value: unknown) => {
    writeHits=0;
    writeMisses=0;
    const batch = makeBatch();
    const writeRoot = newWriteBatch(batch);
    const [hash] = writeRoot(value, ANY);
    const promise = put(batch);
    console.log({writeHits, writeMisses});
    return [hash, promise] as const;
  }
  const unpin = async (hash: Uint8Array) => {
    const {bf, dp} = await fetch(hash);
    const batch = makeBatch();
    batch.pin(hash.toHex(), bf, dp, -1);
    return put(batch);
  }
  const get = (hash: Uint8Array) => {
    readHits=0;
    readMisses=0;
    const res = readRoot(hash, READ_ANY);
    console.log({readHits, readMisses});
    return res;
  }
  return {pin, unpin, get};
}

function wrapWeakCache<K,V>(
  onMiss: (key: K) => V,
  onHit: (key: K, value: V) => V = (_k,v) => v,
) {
  const cache = new WeakMap<object, V>();
  let hits = 0;
  let misses = 0;
  function weakCacheMemoized(key: K) {
    if (typeof key === 'object' && key !== null) {
      // we can only cache objects in a WeakMap
      const found = cache.get(key);
      if (found !== undefined) {
        hits++;
        return (onHit(key, found));
      }
      misses++;
      const result = (onMiss(key));
      cache.set(key, result);
      return result;
    }
    // console.log('not an object -- will always miss', key);
    return (onMiss(key));
  }
  weakCacheMemoized.stats = () => ({hits, misses});
  weakCacheMemoized.reset = () => {hits=0; misses=0;};
  return weakCacheMemoized;
}

// class WeakCache<K,V> {
//   private map = new WeakMap<object,V>();
//   get(key: K) {
//     if (typeof key === 'object' && key !== null) {
//       return this.map.get(key);
//     }
//   }
//   set(key: K, value: V) {
//     if (typeof key === 'object' && key !== null) {
//       this.map.set(key, value);
//     }
//   }
// }

// Like WeakMap, but instead of the keys, it's the values that are allowed to be garbage-collected.
class WeakValueCache<V> {
  private map = new Map<string, WeakRef<WeakKey>>();
  private registry = new FinalizationRegistry<string>(key => {
    // The object died. Only delete if the entry wasn't replaced in the meantime.
    const ref = this.map.get(key);
    if (ref && ref.deref() === undefined) this.map.delete(key);
  });
  get(key: string): V | undefined {
    return this.map.get(key)?.deref() as V | undefined;
  }
  set(key: string, value: V) {
    if (typeof value === 'object' && value !== null) {
      this.map.set(key, new WeakRef(value));
      this.registry.register(value, key);
    }
  }
}

// function makeWeakValueCache<O>(fn: (input: string) => O) {
//   const cache = new WeakValueCache<O>();
//   let hits = 0;
//   let misses = 0;
//   function weakValueCacheMemoized(input: string) {
//     const found = cache.get(input);
//     if (found) {
//       hits++
//       return found;
//     }
//     misses++;
//     const output = fn(input);
//     cache.set(input, output);
//     return output;
//   }
//   weakValueCacheMemoized.stats = () => ({hits, misses});
//   weakValueCacheMemoized.reset = () => {hits=0; misses=0;};
//   return weakValueCacheMemoized;
// }