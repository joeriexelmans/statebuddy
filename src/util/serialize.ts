import { blake3 } from '@noble/hashes/blake3.js';
import { transformJSON } from "./json";
import { ByteReader, ByteWriter } from "./byte_writer";
import fakeIndexedDB from 'fake-indexeddb';

const enc = new TextEncoder();
const dec = new TextDecoder();

const TAGS = {
  NULL:      0,
  UNDEFINED: 1,
  TRUE:      2,
  FALSE:     3,
  VARINT:    4,
  DOUBLE:    5,
  STRING:    6,
  ARRAY:     7,
  OBJECT:    8,
  MAP:       9,
  SET:       10,
  IDREF:     11,
}

const RESERVE = 2048;
const THRESHOLD = 1024;
const HASH_LEN = 32;

type ID = Uint8Array<ArrayBuffer>;

type StoreItem = {
  bf: Uint8Array<ArrayBuffer>, // data buffer
  dp: ID[], // dependencies
  rc: number, // reference count
};
// we do not store the data of root items, instead we use it as the key(!)
type RootItem = {
  dp: ID[], // dependencies
  exp: Date, // expiry
};

function wrap<T>(req: IDBRequest<T>) {
  return new Promise<T|undefined>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function makeStore(dbFactory: IDBFactory) {
  const dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = dbFactory.open("statebuddy", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("store");
      req.result.createObjectStore("roots");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  const cache = new WeakMap<any, ID>(); // for storing
  const cache2 = new WeakValueCache<any>(); // for loading
  const cache3 = new Map<string, Promise<any>>; // also for loading

  async function put(value: any, expiry: Date) {
    // start DB transaction...
    const db = await dbPromise;
    const tx = db.transaction(["store", "roots"], "readwrite");
    const store = tx.objectStore("store");
    const roots = tx.objectStore("roots");

    // create ByteWriter
    const w = new ByteWriter(RESERVE);
    const allocated = [] as string[];
    const reused = [] as string[];

    // recursive serialization function
    async function pin(value: any, path: string[]): Promise<[number, ID[]]> {
      const cachedHash = cache.get(value);
      if (cachedHash) {
        // hash in cache -> store lookup
        const storeItem = await wrap<StoreItem>(store.get(cachedHash));
        if (storeItem) {
          // inc refcount
          await wrap(store.put({...storeItem, rc: storeItem.rc + 1}, cachedHash));
          tx.addEventListener('complete', () => reused.push(path.join('.')));
          // return existing hash
          w.u8(TAGS.IDREF);
          return [
            1 + w.bytes(new Uint8Array(cachedHash)),
            [cachedHash], // you'll depend on me
          ];
        }
        console.warn("cached but not in store: ", value);
      }
      // hash not in cache -> recursively serialize
      const [ourSize, ourDeps] = await transformJSON<Promise<[number, ID[]]>>(value, {
        null: async () => {
          w.u8(TAGS.NULL);
          return [1, []]; // one byte written
        },
        undefined: async () => {
          w.u8(TAGS.UNDEFINED);
          return [1, []]; // one byte written
        },
        boolean: async b =>  {
          w.u8(b ? TAGS.TRUE : TAGS.FALSE);
          return [1, []]; // one byte written
        },
        number: async n => {
          if (Number.isInteger(n) && n >= 0) {
            w.u8(TAGS.VARINT);
            return [1 + w.varint(n), []];
          }
          else {
            w.u8(TAGS.DOUBLE);
            w.f64(n);
            return [9, []];
          }
        },
        string: async s => {
          w.u8(TAGS.STRING);
          return [1 + serializeString(s, w), []];
        },
        array: async a => {
          w.u8(TAGS.ARRAY);
          const [size, deps] = await serializeSequential(a.length, a, path);
          return [
            1 + size,
            deps,
          ];
        },
        object: async o => {
          w.u8(TAGS.OBJECT);
          const entries = Object.entries(o).sort((a,b) => a[0].localeCompare(b[0]));
          const [size, deps] = await serializeMapped(entries.length, entries, path);
          return [1 + size, deps];
        },
        map: async m => {
          w.u8(TAGS.MAP);
          const [size, deps] = await serializeMapped(m.size, m, path);
          return [1 + size, deps];
        },
        set: async s => {
          w.u8(TAGS.SET);
          const [size, deps] = await serializeSequential(s.size, s, path);
          return [1 + size, deps];
        },
        error: () => {throw new Error('invalid: ' + path.join('.'))},
      });
      
      if (ourSize > THRESHOLD) {
        // we're too big -> create store entry for ourselves
        const ourBuf = w.popLastBytes(ourSize); // "pop" ourselves from the "stack"
        const ourHash = blake3(ourBuf);

        // different JavaScript objects may have the same value (and thus, same hash)
        const storeItem = await wrap<StoreItem>(store.get(ourHash));
        if (storeItem) {
          // a different object with same value already exists in store -> inc refcount
          store.put({...storeItem, rc: storeItem.rc + 1}, ourHash);
          tx.addEventListener('complete', () => reused.push(path.join('.')));
          for (const dep of ourDeps) {
            // undo pinning the deps
            unpin(store, dep);
          }
        }
        else {
          // create in store
          store.put({
            bf: ourBuf, 
            dp: ourDeps,
            rc: 1,
          }, ourHash);
          tx.addEventListener('complete', () => allocated.push(path.join('.')));
        }
        tx.addEventListener('complete', () => {
          // WeakMap can only have objects as keys:
          if (typeof value === 'object' && value !== null)
            cache.set(value, ourHash);
        });
        w.u8(TAGS.IDREF);
        return [1 + w.bytes(ourHash), [ourHash]];
      }
      // otherwise ...
      return [ourSize, ourDeps];
    }
    // helpers ...
    async function serializeSequential(len: number, entries: Iterable<any>, path: string[]) {
      let ourSize = w.varint(len);
      const ourDeps = [];
      let i=0;
      for (const item of entries) {
        const [size, deps] = await pin(item, [...path, i.toString()]);
        ourSize += size;
        ourDeps.push(...deps);
        i++;
      }
      return [ourSize, ourDeps] as const;
    }
    async function serializeMapped(len: number, entries: Iterable<[string, any]>, path: string[]) {
      let ourSize = w.varint(len);
      const ourDeps = [];
      for (const [k,v] of entries) {
        ourSize += serializeString(k, w);
        const [size, deps] = await pin(v, [...path,k]);
        ourSize += size;
        ourDeps.push(...deps);
      }
      return [ourSize, ourDeps] as const;
    }
    const [_, deps] = await pin(value, []);

    const ourBuf = w.buf.slice(0, w.pos);
    const rootItem = await wrap<RootItem>(roots.get(ourBuf));
    if (rootItem) {
      // root already existed ->
      // we unnecessarily incremented refcounts on our deps
      deps.forEach(d => unpin(store, d));
    }
    roots.put({
        dp: deps,
        exp: expiry,
      } as RootItem,
      ourBuf,
    );
    
    return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
      tx.addEventListener('complete', () => {
        console.log({allocated, reused});
        resolve(ourBuf);
      });
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject('aborted');
    });
  }

  async function unpin(store: IDBObjectStore, hash: ID) {
    const storeItem = await wrap<StoreItem>(store.get(hash));
    if (!storeItem) {
      console.warn("no such store item");
      return;
    }
    if (storeItem.rc === 1) {
      for (const dep of storeItem.dp) {
        await unpin(store, dep);
      }
      store.delete(hash);
    }
    else {
      await wrap(store.put({
        ...storeItem,
        rc: storeItem.rc - 1,
      } as StoreItem, hash));
    }
  }

  async function forget(rootBuf: Uint8Array<ArrayBuffer>) {
    // start DB transaction...
    const db = await dbPromise;
    const tx = db.transaction(["store", "roots"], "readwrite");
    const store = tx.objectStore("store");
    const roots = tx.objectStore("roots");

    const rootItem = await wrap<RootItem>(roots.get(rootBuf));
    if (!rootItem) {
      console.warn("no such root:", rootBuf);
      return;
    }
    
    for (const dep of rootItem.dp) {
      await unpin(store, dep);
    }

    roots.delete(rootBuf);

    return new Promise((resolve, reject) => {
      tx.addEventListener('complete', resolve);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject('aborted');
    })
  }


  async function get(rootBuf: Uint8Array<ArrayBuffer>) {
    // start DB transaction...
    const db = await dbPromise;
    const tx = db.transaction(["roots"], "readonly");
    const roots = tx.objectStore("roots");

    const rootItem = await wrap<RootItem>(roots.get(rootBuf));
    if (!rootItem) {
      console.warn("no such root:", rootBuf);
      return;
    }

    // parsing the bytes is synchronous and sequential.
    // store lookups (hash dereferencing) is asynchronous and can happen concurrently.
    function deserialize(r: ByteReader): SyncOrAsyncResult<any> {
      const tag = r.u8();
      switch (tag) {
        case TAGS.NULL:
          return {kind: "sync", value: null};
        case TAGS.UNDEFINED:
          return {kind: "sync", value: undefined};
        case TAGS.TRUE:
          return {kind: "sync", value: true};
        case TAGS.FALSE:
          return {kind: "sync", value: false};
        case TAGS.VARINT:
          return {kind: "sync", value: r.varint()};
        case TAGS.DOUBLE:
          return {kind: "sync", value: r.f64()};
        case TAGS.STRING: {
          return {kind: "sync", value: deserializeString(r)};
        }
        case TAGS.ARRAY: {
          return syncOrAsync(promises => {
            const len = r.varint();
            const arr = new Array(len);
            for (let i=0; i<len; i++) {
              const child = deserialize(r);
              if (child.kind === "sync") {
                arr[i] = child.value;
              }
              else {
                promises.push(child.promise.then(v => arr[i] = v));
              }
            }
            return arr;
          });
        }
        case TAGS.OBJECT: {
          return syncOrAsync(promises => {
            const len = r.varint();
            const res = {} as {[key: string]: any};
            for (let i=0; i<len; i++) {
              const key = deserializeString(r);
              const val = deserialize(r);
              if (val.kind === "sync") {
                res[key] = val;
              }
              else {
                promises.push(val.promise.then(val => res[key] = val));
              }
            }
            return res;
          });
        }
        case TAGS.SET: {
          return syncOrAsync(promises => {
            const len = r.varint();
            const set = new Set();
            for (let i=0; i<len; i++) {
              const child = deserialize(r);
              if (child.kind === "sync")
                set.add(child.value);
              else
                promises.push(child.promise.then(v => set.add(v)));
            }
            return set;
          })
        }
        case TAGS.MAP: {
          return syncOrAsync(promises => {
            const len = r.varint();
            const map = new Map<string, any>();
            for (let i=0; i<len; i++) {
              const key = deserializeString(r);
              const child = deserialize(r);
              if (child.kind === "sync")
                map.set(key, child.value)
              else
                promises.push(child.promise.then(val => map.set(key, val)));
            }
            return map;
          })
        }
        case TAGS.IDREF: {
          const hash = r.bytes(HASH_LEN);
          return {kind: "async", promise: loadStoreItem(hash)};
        }
        default:
          throw new Error("unknown tag: " + tag);
      }
    }

    async function loadStoreItem(hash: ID): Promise<any> {
      const tx = db.transaction(["store"], "readonly");
      const store = tx.objectStore("store");
      const binString = String.fromCharCode(...hash);
      const cachedValue = cache2.get(binString);
      if (cachedValue !== undefined) {
        return cachedValue;
      }
      let promise = cache3.get(binString);
      if (promise === undefined) {
        promise = (async () => {
          const storeItem = await wrap<StoreItem>(store.get(hash));
          if (!storeItem) {
            throw new Error("not found in store: " + hash.toHex());
          }
          const value = await deserialize(new ByteReader(storeItem.bf));
          if (typeof value === "object" && value !== null)
            cache2.set(binString, value);
          return value;
        })().finally(() => cache3.delete(binString));
        cache3.set(binString, promise);
      }
      return promise;
    }

    const result = deserialize(new ByteReader(rootBuf));
    if (result.kind === "sync")
      return result.value
    else
      return result.promise;
  }

  return {put, forget, get};
}

function serializeString(s: string, w: ByteWriter) {
  const buf = enc.encode(s);
  let size = w.varint(buf.byteLength);
  size += w.bytes(buf);
  return size;
}

function deserializeString(r: ByteReader) {
  const len = r.varint();
  const buf = r.bytes(len);
  return dec.decode(buf);
}

// Like WeakMap, but instead of the keys, it's the values that are allowed to be garbage-collected.
class WeakValueCache<V extends object> {
  private map = new Map<string, WeakRef<V>>();
  private registry = new FinalizationRegistry<string>(key => {
    // The object died. Only delete if the entry wasn't replaced in the meantime.
    const ref = this.map.get(key);
    if (ref && ref.deref() === undefined) this.map.delete(key);
  });

  get(key: string): V | undefined {
    return this.map.get(key)?.deref();
  }

  set(key: string, value: V) {
    this.map.set(key, new WeakRef(value));
    this.registry.register(value, key);
  }
}

type SyncOrAsyncResult<T> =
     {kind: "sync", value: T}
   | {kind: "async", promise: Promise<T>};

function syncOrAsync<T>(fn: (promises: Promise<any>[]) => any): SyncOrAsyncResult<T> {
  const promises = [] as Promise<any>[];
  const res = fn(promises);
  if (promises.length) {
    return {kind: "async",  promise: (async () => {
      await Promise.all(promises);
      return res;
    })()}
  }
  else {
    return {kind: "sync", value: res};
  }
}


// see if it works ...

// const store = makeStore(fakeIndexedDB);

// const twoWeeks = new Date();
// twoWeeks.setDate(twoWeeks.getDate() + 14);

// const t = "sdlkfjsdfklsdjfasdkljgsdf;kgljawer;gokjhasdfg;jkadfhgna;kjglhsd;klgajhdfng;klsdfgjhn;sdfklgjasdf;gkljadsfgkl;jfhdgn;iaoerujhngb;eiorfnaerogjhnerp;iugbhnoarep;uhniogoawegjhop;iewgnheroi;gjhnaeodgp;hnweop;giawep;ogijsdhgp;ioahsdfgioup;aerjghiop;egjhniop;awgjhnaop;iegjhopadvijasdfgvkl;adjnfmg;kljeragnop;riagjhndf;klvbgjfadgjhkl;asiopuerjgh9pre8tuywse489ugyjhseroi;gujhp[0s98[u4jhe9p[8ujh53r9phys8ujrtgy9p3r4ujtypg9[uj8as34gy[90jaswe49p[gjh8asz3gyh9uje34rgty9p0jas4ur30gyh[ja4s3r[gyh0uja5s[0ytgujhaser[gjhna[03ghyjna3904[tguj49ug0yj9[034eutg9[0a34tgua9[043tgujae49[0ptuj49[tg0uja4[09tguja349[0tguj9[0a43tguja9[03wtguja349[0tguf9[0a34tgujf[0a9w3tgfuj9[094tguj[094etfg09[a4w3tguj[90wtguj4tg90uj";

// const a = await store.put({x: 1, y: 2, t}, twoWeeks);
// const b = await store.put({a: 99, t}, twoWeeks);

// console.log(await store.get(a));
// console.log(await store.get(b));

