import { transformJSON } from "@/util/json";
import { ANY, BOOLEAN, MAP_TAGS, NULL, NUMBER, SEQ_TAGS, Shape, STRING, UNDEFINED, WriteShapeInfo } from "./common";
import { arraysEqual } from "@/util/is_equal";

export type InferShapeFn = (value: unknown) => WriteShapeInfo;

export function makeShapeInferencer(fn: (inferShape: InferShapeFn) => InferShapeFn, inlineThreshold = 512): InferShapeFn {
  const inferShape = fn(function inferShape(value: unknown) {
    const shapeInfo = transformJSON<WriteShapeInfo>(value, {
      undefined: () => ({shape: UNDEFINED, payload: 0}),
      null: () => ({shape: NULL, payload: 0}),
      number: (n) => ({shape: NUMBER, payload: numberPayload(n)}),
      string: (s) => {
        const len = utf8Size(s);
        return ({shape: STRING, payload: varintSize(len)+len});
      },
      boolean: () => ({shape: BOOLEAN, payload: 1}),
      array: (a) => getSeqShape(a, 'ARRAY'),
      set: (s) => getSeqShape(s, 'SET'),
      object: (o) => {
        const entries = Object.entries(o).sort(([ka],[kb]) => strCmp(ka,kb));
        return getMapShape(entries, 'OBJECT')
      },
      map: (m) => {
        const entries = [...m.entries()].sort(([ka],[kb]) => strCmp(ka,kb));
        return getMapShape(entries, 'MAP')
      },
      error: () => {throw new Error("error!")}
    });
    if (shapeInfo.payload >= inlineThreshold) {
      return {
        shape: {t: 'ref', shapeInfo},
        payload: 32,
      }
    }
    return shapeInfo;
  });
  function getSeqShape(es: Iterable<unknown>, tag: keyof typeof SEQ_TAGS): WriteShapeInfo {
    let commonShape;
    let payload = 0;
    let i = 0;
    for (const e of es) {
      const info = inferShape(e);
      payload += info.payload;
      if (commonShape === undefined) {
        commonShape = info.shape;
      }
      else {
        commonShape = unify(commonShape, info.shape);
      }
      i++
    }
    const shape: Shape<WriteShapeInfo> = {
      t: 'seqlike',
      tag,
      elem: commonShape || ANY,
    };
    return {shape, payload: varintSize(i) + payload}
  }
  function getMapShape(entries: [string, unknown][], tag: keyof typeof MAP_TAGS): WriteShapeInfo {
    const keys = entries.map(([k]) => k)
    const infos = entries.map(([_,v]) => inferShape(v));
    const shape: Shape<WriteShapeInfo> = {
      t: 'maplike',
      tag,
      keys,
      values: infos.map(i => i.shape),
    };
    return {shape, payload: varintSize(entries.length) + infos.reduce((payload, i) => payload + i.payload, 0)}
  }
  return inferShape;
}

function unify(a: Shape<WriteShapeInfo>, b: Shape<WriteShapeInfo>): Shape<WriteShapeInfo> {
  if (a.t === 'prim' && b.t === 'prim') return a.tag === b.tag ? a : ANY;
  if (a.t === 'seqlike' && b.t === 'seqlike') {
    if (a.tag === b.tag) {
      const unified = unify(a.elem, b.elem)
      return {t: 'seqlike', tag: a.tag, elem: unified};
    }
  }
  if (a.t === 'maplike' && b.t === 'maplike')
    if (a.tag === b.tag)
      if (arraysEqual(a.keys, b.keys))
        return {t: 'maplike', tag: a.tag, keys: a.keys, values: a.values.map((k, i) => unify(k, b.values[i]))};
  return ANY;
}
// can't use localCompare, that's platform-dependent and we want deterministic serialization.
function strCmp(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}
function numberPayload(n: number) {
  if (Number.isSafeInteger(n)) {
    if (n >= -32 && n <= 31) return 1;
    else {
      return 1 + varintSize(n);
    }
  }
  else return 9;
}
function utf8Size(s: string) {
  return new TextEncoder().encode(s).byteLength;
}
function varintSize(n: number) {
  let size = 1;
  while (n >= 128) { n = Math.floor(n / 128); size++ }
  return size;
}
