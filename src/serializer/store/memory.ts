import { Batch } from "../batch";
import { FetchFn, makeCachedStore } from "../cache";
import { HashFn } from "../writer";

export function makeInMemoryStore(hashFn: HashFn) {
  const store = new Map<string, {buf: Uint8Array, rc: number, deps: Set<string>}>();
  console.log(store);
  const fetch: FetchFn = async (key: Uint8Array) => {
    const hex = key.toHex();
    const found = store.get(hex);
    if (!found) throw new Error("fetch: no such hash!!");
    return found;
  }
  const put = (batch: Batch) => {
    const items = [];
    for (const [hex, {buf, deps, delta}] of batch.m) {
      const item = store.get(hex) || (() => {
        const item = {buf, rc: 0, deps};
        store.set(hex, item);
        return item;
      })();
      item.rc += delta;
      items.push([hex, item] as const);
    }
    for (const [hex, item] of items) {
      collectGarbage(hex, item);
    }
    // console.log('store size', store.size);
    return Promise.resolve();
  }
  function collectGarbage(hex: string, item: {deps: Set<string>, rc: number}) {
    if (item.rc === 0) {
      store.delete(hex);
      for (const dep of item.deps) {
        const child = store.get(dep);
        if (child) {
          child.rc -= 1;
          collectGarbage(dep, child);
        }
      }
    }
  }
  return makeCachedStore(hashFn, fetch, put);
}
