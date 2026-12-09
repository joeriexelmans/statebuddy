import { ByteReader } from "./byte_writer_reader";
import { ANY, BOOLEAN, MAP_TAGS, NULL, NUMBER, NUMBER_TAGS, PRIM_TAGS, ReadShapeInfo, REF_TAG, SEQ_TAGS, Shape, STRING, UNDEFINED } from "./common";
import { HashFn } from "./writer";

type ReadRootFn = (hash: Uint8Array, shape: ReadShapeInfo) => unknown | Promise<unknown>
type MakeReaderFn = (r: ByteReader) => (s: Shape<ReadShapeInfo>) => unknown | Promise<unknown>;

export function makeReaderContext(hashFn: HashFn, fn: (makeReader: MakeReaderFn) => ReadRootFn) {
  const readRoot = fn(function makeReader(r: ByteReader) {
    async function read(shape: Shape<ReadShapeInfo>): Promise<unknown> {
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
              return await read(actualShape);
            }
          }
        case 'ref': {
          const hash = r.bytesNonCopy(hashFn.len);
          return await readRoot(hash, shape.shapeInfo);
        }
        case 'seqlike': {
          const len = r.varint();
          if (shape.tag === 'ARRAY') {
            const arr = new Array(len);
            for (let i=0; i<len; i++) {
              arr[i] = await read(shape.elem);
            }
            return arr;
          }
          else {
            const set = new Set();
            for (let i=0; i<len; i++) {
              set.add(await read(shape.elem));
            }
            return set;
          }
        }
        case 'maplike': {
          if (shape.tag === 'OBJECT') {
            const obj = {} as {[key: string]: unknown};
            for (let i=0; i<shape.values.length; i++) {
              obj[shape.keys[i]] = await read(shape.values[i]);
            }
            return obj;
          }
          else {
            const map = new Map<string, unknown>();
            for (let i=0; i<shape.values.length; i++) {
              map.set(shape.keys[i], await read(shape.values[i]));
            }
            return map;
          }
        }
      }
    }
    function readShape(): Shape<ReadShapeInfo> {
      const tag = r.u8();
      switch (tag) {
        case PRIM_TAGS.UNDEFINED:
          return UNDEFINED;
        case PRIM_TAGS.NULL:
          return NULL;
        case PRIM_TAGS.BOOLEAN:
          return BOOLEAN;
        case PRIM_TAGS.NUMBER:
          return NUMBER;
        case PRIM_TAGS.STRING:
          return STRING;
        case PRIM_TAGS.ANY:
          return ANY;
        case REF_TAG: {
          const shapeBegin = r.pos;
          const shape = readShape();
          const shapeEnd = r.pos;
          const shapeBuf = r.buf.subarray(shapeBegin, shapeEnd);
          const shapeHash = hashFn.fn(shapeBuf);
          return {t: 'ref', shapeInfo: {
            shape, hash: shapeHash,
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

    function readSeqLike(tag: keyof typeof SEQ_TAGS): Shape<ReadShapeInfo> {
      const elem = readShape();
      return {t: 'seqlike', elem, tag};
    }

    function readMapLike(tag: keyof typeof MAP_TAGS): Shape<ReadShapeInfo> {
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
