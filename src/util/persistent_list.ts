const BITS = 5; // <-- sweet spot
const SIZE = 1 << BITS;
const MASK = SIZE - 1;

export type List<T> = {
  len: number,
  root: Root<T>,
  tail: T[],
}

type Root<T> = (Root<T>[] | T[][]);

export const initial: List<any> = {
  len: 0,
  root: [],
  tail: [],
}

// smallest d such that chunk index `idx` fits in a tree whose root has depth d
// (depth 0 = root is an array of up to 32 chunks)
function levelsFor(idx: number): number {
  let d = 0;
  while ((idx >> (BITS * (d + 1))) !== 0) d++;
  return d;
}

// a node of the given depth containing a single chunk at its leftmost position
function path<T>(depth: number, chunk: T[]): Root<T> {
  return (depth === 0 ? [chunk] : [path(depth - 1, chunk)]) as Root<T>;
}

function insert<T>(node: Root<T>, chunk: T[], k: number, depth: number): Root<T> {
  if (depth === 0) return [...node, chunk] as Root<T>;
  // all lower digits zero => this chunk starts a new child at this level
  if ((k & ((1 << (BITS * depth)) - 1)) === 0) {
    return [...node, path(depth - 1, chunk)] as Root<T>;
  }
  const last = node[node.length - 1] as Root<T>;
  const copy = node.slice() as Root<T>[];
  copy[copy.length - 1] = insert(last, chunk, k, depth - 1);
  return copy as Root<T>;
}

export function push<T>({ len, root, tail }: List<T>, item: T): List<T> {
  const newTail = [...tail, item];
  if (newTail.length < SIZE) return { len: len + 1, root, tail: newTail };

  const k = len >> BITS;                       // index of the chunk being added
  const curDepth = k === 0 ? 0 : levelsFor(k - 1);
  const needDepth = levelsFor(k);
  const newRoot = needDepth > curDepth
    ? ([root, path(curDepth, newTail)] as Root<T>)   // grow: old root + new sibling
    : insert(root, newTail, k, curDepth);
  return { len: len + 1, root: newRoot, tail: [] };
}

export function get<T>(l: List<T>, i: number): T {
  const treeLen = (l.len >> BITS) << BITS;
  if (i >= treeLen) return l.tail[i - treeLen];
  const k = i >> BITS;
  const chunks = l.len >> BITS;
  let node: any = l.root;
  for (let d = chunks <= 1 ? 0 : levelsFor(chunks - 1); d > 0; d--) {
    node = node[(k >> (BITS * d)) & MASK];
  }
  return node[k & MASK][i & MASK];
}

export function from<T>(item: T) {
  return push(initial, item);
}
export function last<T>(list: List<T>) {
  return get(list, list.len-1);
}
export function fromArray<T>(arr: T[]) {
  return arr.reduce((res, cur) => push(res, cur), initial);
}

export default {
  initial,
  push,
  get,
  from,
  last,
  fromArray,
}