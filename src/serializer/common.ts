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

export type Shape =
  | {t: 'prim', tag: keyof typeof PRIM_TAGS}
  | {t: 'maplike', tag: keyof typeof MAP_TAGS, keys: string[], values: Shape[]}
  | {t: 'seqlike', tag: keyof typeof SEQ_TAGS, elem: Shape}
  | {t: 'ref', shapeInfo: ShapeInfo}

export type ShapeInfo = {shape: Shape, payload: number};


// @ts-ignore
export const PRIM_SHAPES: {[Property in keyof typeof PRIM_TAGS]: Shape} = Object.fromEntries(Object.keys(PRIM_TAGS).map((tag) =>
  ([tag, {t: 'prim', tag} as Shape])));
