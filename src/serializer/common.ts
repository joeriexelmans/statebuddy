// One possible improvement for the future: since each tag needs at most 4 bits, we could pack 2 tags together into one byte.
export const PRIM_TAGS = {
  UNDEFINED:  0, // ()
  NULL:       1, // ()
  BOOLEAN:    2, // true | false
  NUMBER:     3, // double | smallint | positive varint | negative varint
  STRING:     5, // length (varint), utf-8 bytes
  ANY:        6,
}
export const REF_TAG = 7;
export const SEQ_TAGS = {
  ARRAY:         8, // type, length (varint), children
  SET:           9, // type, length (varint), children
}
export const MAP_TAGS = {
  OBJECT:       10, // type (num of fields, each field: (length (varint), utf-8 bytes, field type))
  MAP:          11, // type (num of fields, each field: (length (varint), utf-8 bytes, field type))
}

// We can encode numbers in 3 ways
export const NUMBER_TAGS = {
  DOUBLE:       0b00000000, // IEEE 754 double precision
  SMALLINT:     0b01000000, // last six bits are 2's complement -> so we encode between -32 and 31
  VARPOSINT:    0b10000000, // 
  VARNEGINT:    0b11000000, // 
}

export type Shape<ShapeInfo> =
  | {t: 'prim', tag: keyof typeof PRIM_TAGS}
  | {t: 'maplike', tag: keyof typeof MAP_TAGS, keys: string[], values: Shape<ShapeInfo>[]}
  | {t: 'seqlike', tag: keyof typeof SEQ_TAGS, elem: Shape<ShapeInfo>}
  | {t: 'ref', shapeInfo: ShapeInfo}

// When serializing the shape of a value, we need to know the estimated size of the value to decide when to 'split' the value into a separate store chunk
export type WriteShapeInfo = {shape: Shape<WriteShapeInfo>, payload: number};

// When deserializing the shape of a value, we also keep the hash of the serialized shape because it serves as a key in our read-cache.
export type ReadShapeInfo = {shape: Shape<ReadShapeInfo>, hash: Uint8Array};

export const UNDEFINED: Shape<any> = {t: 'prim', tag: 'UNDEFINED'};
export const NULL: Shape<any> = {t: 'prim', tag: 'NULL'};
export const NUMBER: Shape<any> = {t: 'prim', tag: 'NUMBER'};
export const STRING: Shape<any> = {t: 'prim', tag: 'STRING'};
export const ANY: Shape<any> = {t: 'prim', tag: 'ANY'};
export const BOOLEAN: Shape<any> = {t: 'prim', tag: 'BOOLEAN'};
