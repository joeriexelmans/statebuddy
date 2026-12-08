import { ByteReader } from "./byte_writer_reader";
import { MAP_TAGS, NUMBER_TAGS, PRIM_SHAPES, PRIM_TAGS, REF_TAG, SEQ_TAGS, Shape } from "./common";

export type FetchFn = (hash: Uint8Array) => Promise<Uint8Array|undefined>;
type ReadRootFn = (hash: Uint8Array, shape: Shape) => unknown | Promise<unknown>
type MakeReaderFn = (r: ByteReader) => (s: Shape) => unknown | Promise<unknown>;

export function makeReaderContext(hashLen: number, fetch: FetchFn, fn: (makeReader: MakeReaderFn) => ReadRootFn) {
  const readRoot = fn(function makeReader(r: ByteReader) {
    function read(shape: Shape): unknown | Promise<unknown> {
      switch (shape.t) {
        case 'prim':
          switch (shape.tag) {
            case 'UNDEFINED':
              return undefined;
            case 'NULL':
              return null;
            case 'BOOLEAN':
              return Boolean(r.u8());
            case 'NUMBER':
              return readNumber();
            case 'STRING': {
              return readString();
            }
            case 'ANY': {
              const actualShape = readShape();
              return read(actualShape);
            }
          }
        case 'ref': {
          const hash = r.bytesNonCopy(hashLen);
          return readRoot(hash, shape.shapeInfo.shape);
        }
        case 'seqlike': {
          const len = r.varint();
          if (shape.tag === 'ARRAY') {
            const arr = new Array(len);
            for (let i=0; i<len; i++) {
              arr[i] = read(shape.elem);
            }
            return arr;
          }
          else {
            const set = new Set();
            for (let i=0; i<len; i++) {
              set.add(read(shape.elem));
            }
            return set;
          }
        }
        case 'maplike': {
          if (shape.tag === 'OBJECT') {
            const obj = {} as {[key: string]: unknown};
            for (let i=0; i<shape.values.length; i++) {
              obj[shape.keys[i]] = read(shape.values[i]);
            }
            return obj;
          }
          else {
            const map = new Map<string, unknown>();
            for (let i=0; i<shape.values.length; i++) {
              map.set(shape.keys[i], read(shape.values[i]));
            }
            return map;
          }
        }
      }
    }
    function readShape(): Shape {
      const tag = r.u8();
      switch (tag) {
        case PRIM_TAGS.UNDEFINED:
          return PRIM_SHAPES.UNDEFINED;
        case PRIM_TAGS.NULL:
          return PRIM_SHAPES.NULL;
        case PRIM_TAGS.BOOLEAN:
          return PRIM_SHAPES.BOOLEAN;
        case PRIM_TAGS.NUMBER:
          return PRIM_SHAPES.NUMBER;
        case PRIM_TAGS.STRING:
          return PRIM_SHAPES.STRING;
        case PRIM_TAGS.ANY:
          return PRIM_SHAPES.ANY;
        case REF_TAG: {
          const payload = r.varint();
          const shape = readShape();
          return {t: 'ref', shapeInfo: {
            shape, payload,
          }};
        }
        case SEQ_TAGS.ARRAY:
          return readSeqLike('ARRAY');
        case SEQ_TAGS.SET:
          return readSeqLike('SET');
        case MAP_TAGS.OBJECT:
          return readMapLike('OBJECT');
        case MAP_TAGS.MAP:
          return readMapLike('MAP');
      }
      throw new Error("error!! tag=" + tag);
    }

    function readSeqLike(tag: keyof typeof SEQ_TAGS): Shape {
      const elem = readShape();
      return {t: 'seqlike', elem, tag};
    }

    function readMapLike(tag: keyof typeof MAP_TAGS): Shape {
      const numFields = r.varint();
      let keys = new Array(numFields);
      let values = new Array(numFields);
      for (let i=0; i<numFields; i++) {
        keys[i] = readString();
        values[i] = readShape();
      }
      return {t: 'maplike', keys, values, tag};
    }

    function readString() {
      const len = r.varint();
      const buf = r.bytesNonCopy(len);
      return new TextDecoder().decode(buf);
    }

    function readNumber() {
      const numberTag = r.u8();
      switch (numberTag) {
        case NUMBER_TAGS.DOUBLE:
          return r.f64()
        case NUMBER_TAGS.VARPOSINT:
          return r.varint();
        case NUMBER_TAGS.VARNEGINT:
          return -r.varint();
        default:
          let smallInt = numberTag & (0b00111111);
          if (smallInt > 31) {
            smallInt -= 64; // 6 bits 2's complement
          }
          return smallInt;
      }
    }
    return read;
  });
  return readRoot;
}
