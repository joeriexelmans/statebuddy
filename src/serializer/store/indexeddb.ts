import { Batch } from "../batch";
import { makeCachedStore } from "../cache";
import { HashFn } from "../writer";

type StoreItem = {
  bf: Uint8Array<ArrayBuffer>, // data buffer
  dp: Uint8Array<ArrayBuffer>[], // dependencies
  rc: number, // reference count
};

export function makeIndexedDBStore(dbFactory: IDBFactory, hashFn: HashFn) {
  const dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = dbFactory.open("statebuddy", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("store");
      // req.result.createObjectStore("roots");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  const fetch = async (key: Uint8Array) => {
    // we open a new transaction for every fetch
    // this is the best way to do it: it's not like a bunch of fetches should be one atomic transaction.
    const db = await dbPromise;
    const tx = db.transaction(["store"], "readonly");
    const store = tx.objectStore("store");
    return (await wrap<StoreItem>(store.get(key.slice())))?.bf;
  }
  const put = async (batch: Batch) => {
    // a 'put' only happens 
    const db = await dbPromise;
    const tx = db.transaction(["store"], "readonly");
    const store = tx.objectStore("store");
    for (const [hex, {hash, buf, deps, delta}] of batch.m) {
      const item = await wrap<StoreItem>(store.get(hash));
      if (item) {
        // update refcount
        (store.put({...item, rc: item.rc + delta}, hash));
      }
      else {
        // create store item
        (store.put({bf: buf, deps, rc: delta}, hash));
      }
    }
    return new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => {
        resolve();
      };
      tx.onabort = () => reject("aborted");
      tx.onerror = () => reject(tx.error);
    })
  }
  return makeCachedStore(hashFn, fetch, put);
}

function wrap<T>(req: IDBRequest<T>) {
  return new Promise<T|undefined>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
