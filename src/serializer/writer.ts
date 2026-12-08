import { ByteWriter } from "./byte_writer_reader"
import { MAP_TAGS, NUMBER_TAGS, PRIM_TAGS, REF_TAG, SEQ_TAGS, Shape } from "./common"
import { InferShapeFn } from "./infer_shape";

type Deps = Set<string>;
type WriteFn = (value: unknown, shape: Shape) => readonly [Uint8Array, number];
type MakeWriterFn = (fn: (w: ByteWriter) => (value: unknown, shape: Shape) => Deps) => WriteFn;

export type HashFn = {
  fn: (buf: Uint8Array) => Uint8Array<ArrayBuffer>,
  len: number,
}

export function makeWriterContext(inferShape: InferShapeFn, fn: MakeWriterFn) {
  const writeRoot = fn(function makeWriter(w: ByteWriter) {
    function write(value: unknown, shape: Shape): Deps {
      switch (shape.t) {
        case 'prim':
          switch (shape.tag) {
            case 'UNDEFINED':
              return new Set();
            case 'NULL':
              return new Set();
            case 'BOOLEAN':
              w.u8(Number(value as boolean));
              return new Set();
            case 'NUMBER':
              writeNumber(value as number);
              return new Set();
            case 'STRING': {
              writeString(value as string);
              return new Set();
            }
            case 'ANY': {
              const actualShape = inferShape(value);
              writeShape(actualShape.shape);
              return write(value, actualShape.shape);
            }
          }
        case 'ref': {
          const [hash, len] = writeRoot(value, shape.shapeInfo.shape);
          w.bytes(hash);
          // console.debug(
          //   'estimated:', shape.shapeInfo.payload,
          //   'actual:', len,
          //   shape.shapeInfo.shape,
          // )
          return new Set([hash.toHex()]);
        }
        case 'seqlike': {
          if (shape.tag === 'ARRAY') {
            w.varint((value as unknown[]).length);
          }
          else if (shape.tag === 'SET') {
            w.varint((value as Set<unknown>).size);
          }
          const deps = new Set<string>();
          for (const elem of value as Iterable<unknown>) {
            for (const dep of write(elem, shape.elem)) {
              deps.add(dep);
            }
          }
          return deps;
        }
        case 'maplike': {
          const deps = new Set<string>();
          for (let i=0; i<shape.keys.length; i++) {
            const key = shape.keys[i];
            let childDeps;
            if (shape.tag === 'OBJECT') {
              childDeps = write((value as {[key: string]: unknown})[key], shape.values[i]);
            }
            else {
              childDeps = write((value as Map<string, unknown>).get(key), shape.values[i]);
            }
            for (const dep of childDeps) {
              deps.add(dep);
            }
          }
          return deps;
        }
      }
    }
    function writeShape(shape: Shape) {
      switch (shape.t) {
        case 'prim':
          w.u8(PRIM_TAGS[shape.tag]);
          break;
        case 'ref':
          w.u8(REF_TAG);
          w.varint(shape.shapeInfo.payload);
          writeShape(shape.shapeInfo.shape);
          break;
        case 'seqlike':
          w.u8(SEQ_TAGS[shape.tag]);
          writeShape(shape.elem);
          break;
        case 'maplike':
          w.u8(MAP_TAGS[shape.tag]);
          w.varint(shape.keys.length);
          for (let i=0; i<shape.keys.length; i++) {
            writeString(shape.keys[i]);
            writeShape(shape.values[i]);
          }
          break;
      }
    }
    function writeNumber(n: number) {
      if (Number.isSafeInteger(n)) {
        // Note: in JavaScript, 0 and -0 are different numbers.
        // We preserve this distinction in our serialization.
        if (n < 0 || Object.is(n, -0))
          if (n < -32) {
            w.u8(NUMBER_TAGS.VARNEGINT);
            w.varint(-n);
            return;
          }
          else {
            w.u8(NUMBER_TAGS.SMALLINT | (0b00111111 & n));
          }
        else // n is positive
          if (n > 31) {
            w.u8(NUMBER_TAGS.VARPOSINT);
            w.varint(n);
          }
          else {
            w.u8(NUMBER_TAGS.SMALLINT | (0b00111111 & n));
          }
      }
      else {
        w.u8(NUMBER_TAGS.DOUBLE);
        w.f64(n);
      }
    }
    function writeString(s: string) {
      const buf = new TextEncoder().encode(s);
      w.varint(buf.byteLength);
      w.bytes(buf);
    }
    return write;
  });
  return writeRoot;
}
