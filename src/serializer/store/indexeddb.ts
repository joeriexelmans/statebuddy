import { Batch } from "../batch";
import { makeCachedStore, StoreItem } from "../cache";
import { HashFn } from "../writer";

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
    const item = await wrap<StoreItem>(store.get(key.toHex()));
    if (item === undefined) {
      throw new Error("not in store!");
    }
    return item;
  }
  const put = async (batch: Batch) => {
    // one transaction per batch
    const db = await dbPromise;
    const tx = db.transaction(["store"], "readwrite");
    const store = tx.objectStore("store");

    const writeUpdatedItem = async (hex: string, item: StoreItem) => {
      if (item.rc === 0) {
        wrap(store.delete(hex)); // await or not?
        // reduce refcount of all dependencies:
        for (const hex of item.dp) {
          const item = await wrap(store.get(hex));
          if (item) {
            const updatedItem = {...item, rc: item.rc-1};
            writeUpdatedItem(hex, updatedItem);
          }
        }
      }
      else {
        store.put(item, hex);
      }
    };

    for (const [hex, {bf, dp, delta}] of batch.m) {
      const item = await wrap<StoreItem>(store.get(hex));
      if (item) {
        // update refcount
        const updatedItem = {...item, rc: item.rc + delta};
        await writeUpdatedItem(hex, updatedItem);
      }
      else {
        // create store item
        if (delta !== 0) {
          (store.put({bf: bf, dp, rc: delta}, hex));
        }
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

  return {...makeCachedStore(hashFn, fetch, put)};
}

function wrap<T>(req: IDBRequest<T>) {
  return new Promise<T|undefined>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
