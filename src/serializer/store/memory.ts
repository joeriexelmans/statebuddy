import { Batch } from "../batch";
import { makeCachedStore } from "../cache";
import { HashFn } from "../writer";

export function makeInMemoryStore(hashFn: HashFn) {
  const store = new Map<string, {buf: Uint8Array, rc: number, deps: Uint8Array[]}>();
  const fetch = async (key: Uint8Array) => {
    const hex = key.toHex();
    return store.get(hex)?.buf;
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
    console.log('done put', batch, store);
    
    return Promise.resolve();
  }
  function collectGarbage(hex: string, item: {deps: Uint8Array[], rc: number}) {
    if (item.rc === 0) {
      store.delete(hex);
      for (const d of item.deps) {
        const childHex = d.toHex();
        collectGarbage(childHex, store.get(childHex)!);
      }
    }
  }
  return makeCachedStore(hashFn, fetch, put);
}
