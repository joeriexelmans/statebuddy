import { blake3 } from '@noble/hashes/blake3.js';
import { transformJSON } from "./json";
import { ByteReader, ByteWriter } from "./byte_writer";

const enc = new TextEncoder();
const dec = new TextDecoder();

const TAGS = {
  UNDEFINED:   0x00,
  NULL:        0x01,
  FALSE:       0x02,
  TRUE:        0x03,

  LONGINT:    0x04,
  LONGNEGINT: 0x05,
  LONGARRAY:  0x06,
  LONGOBJECT: 0x07,
  LONGSET:    0x08,
  LONGMAP:    0x09,
  LONGSTRING: 0x0a,
  DOUBLE:     0x0b,
  IDREF:      0x0c,

  // room for a bunch more types //

  // data types that encode a small (0..15 integer) into the last 4 bits of the tag
  SMALLNEGINT: 0x10,
  SMALLINT:    0x20,
  SMALLARRAY:  0x30,
  SMALLOBJECT: 0x40,
  SMALLSET:    0x50,
  SMALLMAP:    0x60,
  SMALLSTRING: 0x70,

  // room for a bunch more types //
}

const RESERVE = 2048;
const THRESHOLD = 1024;
const HASH_LEN = 32;

type ID = Uint8Array<ArrayBuffer>;

export type StoreItem = {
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

    // recursive serialization function
    async function pin(value: any, path: string[]): Promise<ID[]> {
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
          w.bytes(cachedHash);
          return [cachedHash]; // you'll depend on me
        }
        console.warn("cached but not in store: ", value);
      }
      // hash not in cache -> recursively serialize
      const posBefore = w.pos;
      const ourDeps = await transformJSON<Promise<ID[]>>(value, {
        null: async () => {
          w.u8(TAGS.NULL);
          return [];
        },
        undefined: async () => {
          w.u8(TAGS.UNDEFINED);
          return [];
        },
        boolean: async b =>  {
          w.u8(b ? TAGS.TRUE : TAGS.FALSE);
          return [];
        },
        number: async n => {
          if (Number.isSafeInteger(n)) {
            // Note: in JavaScript, 0 and -0 are different numbers.
            // We preserve this distinction in our serialization.
            if (n < 0 || Object.is(n, -0))
              serializeShortLong(w, -n, 'SMALLNEGINT', 'LONGNEGINT');
            else
              serializeShortLong(w, n, 'SMALLINT', 'LONGINT');
          }
          else {
            w.u8(TAGS.DOUBLE);
            w.f64(n);
          }
          return [];
        },
        string: async s => {
          serializeString(s, w);
          return [];
        },
        array: async a => {
          serializeShortLong(w, a.length, 'SMALLARRAY', 'LONGARRAY');
          return serializeSequential(a, path);
        },
        object: async o => {
          const entries = Object.entries(o).sort((a,b) => strCmp(a[0], b[0]));
          serializeShortLong(w, entries.length, 'SMALLOBJECT', 'LONGOBJECT');
          return serializeMapped(entries, path);
        },
        map: async m => {
          serializeShortLong(w, m.size, 'SMALLMAP', 'LONGMAP');
          return serializeMapped([...m.entries()].sort((a,b)=>strCmp(a[0],b[0])), path);
        },
        set: async s => {
          serializeShortLong(w, s.size, 'SMALLSET', 'LONGSET');
          return serializeSequential(s, path);
        },
        error: () => {throw new Error('invalid: ' + path.join('.'))},
      });

      // now that we've serialized ourselves, we know our own size:
      const ourSize = w.pos - posBefore;
      
      if (ourSize >= THRESHOLD) {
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
            await unpin(store, dep);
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
        w.bytes(ourHash);
        return [ourHash];
      }
      // otherwise ...
      return ourDeps;
    }
    // helpers ...
    async function serializeSequential(entries: Iterable<any>, path: string[]) {
      const ourDeps = [];
      let i=0;
      for (const item of entries) {
        const deps = await pin(item, [...path, i.toString()]);
        ourDeps.push(...deps);
        i++;
      }
      return ourDeps;
    }
    async function serializeMapped(entries: Iterable<[string, any]>, path: string[]) {
      const ourDeps = [];
      for (const [k,v] of entries) {
        const kBuf = enc.encode(k);
        w.varint(kBuf.byteLength)
        w.bytes(kBuf);
        const deps = await pin(v, [...path,k]);
        ourDeps.push(...deps);
      }
      return ourDeps;
    }

    // start DB transaction...
    const db = await dbPromise;
    const tx = db.transaction(["store", "roots"], "readwrite");
    const store = tx.objectStore("store");
    const roots = tx.objectStore("roots");
    const w = new ByteWriter(RESERVE);
    const allocated = [] as string[];
    const reused = [] as string[];

    try {
      const deps = await pin(value, []); // <-- writes w.buf
      const ourBuf = w.buf.slice(0, w.pos);
      const rootItem = await wrap<RootItem>(roots.get(ourBuf));
      if (rootItem) {
        // root already existed ->
        // we unnecessarily incremented refcounts on our deps
        for (const d of deps) {
          // i think we have to do it sequentially here, or the many concurrent reads/writes will get completely tangled up
          await unpin(store, d);
        }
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
    } catch (e) {
      tx.abort();
      throw e;
    }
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

    try {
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
    catch (e) {
      tx.abort();
      throw e;
    }
  }

  async function get(rootBuf: Uint8Array<ArrayBuffer>) {
    // start DB transaction...
    const db = await dbPromise;
    const tx = db.transaction(["roots"], "readonly");
    const roots = tx.objectStore("roots");

    const rootItem = await wrap<RootItem>(roots.get(rootBuf));
    if (!rootItem) {
      throw new Error("no such root: " + rootBuf.toHex());
    }

    // parsing the bytes is synchronous and sequential.
    // store lookups (hash dereferencing) is asynchronous and can happen concurrently.
    function deserialize(r: ByteReader, path: string[]): SyncOrAsyncResult<any> {
      const tag = r.u8();
      const processedTag = (tag > 0x0f) ? (tag & 0xf0) : tag;
      const smallNumber = tag & 0x0f;

      const readArray = (len: number) => {
        return syncOrAsync(promises => {
          const arr = new Array(len);
          for (let i=0; i<len; i++) {
            const child = deserialize(r, [...path, i.toString()]);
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
      const readObject = (len: number) => {
        return syncOrAsync(promises => {
          const res = {} as {[key: string]: any};
          for (let i=0; i<len; i++) {
            const key = deserializeLongString(r);
            const val = deserialize(r, [...path, key]);
            if (val.kind === "sync") {
              Object.defineProperty(res, key, {value: val.value});
            }
            else {
              promises.push(val.promise.then(val => res[key] = val));
            }
          }
          return res;
        });
      }
      const readSet = (len: number) => {
        return syncOrAsync(promises => {
          const set = new Set();
          for (let i=0; i<len; i++) {
            const child = deserialize(r, [...path, i.toString()]);
            if (child.kind === "sync")
              set.add(child.value);
            else
              promises.push(child.promise.then(v => set.add(v)));
          }
          return set;
        })
      }
      const readMap = (len: number) => {
        return syncOrAsync(promises => {
          const map = new Map<string, any>();
          for (let i=0; i<len; i++) {
            const key = deserializeLongString(r);
            const child = deserialize(r, [...path, key]);
            if (child.kind === "sync")
              map.set(key, child.value)
            else
              promises.push(child.promise.then(val => map.set(key, val)));
          }
          return map;
        })
      }

      switch (processedTag) {
        case TAGS.NULL:
          return {kind: "sync", value: null};
        case TAGS.UNDEFINED:
          return {kind: "sync", value: undefined};
        case TAGS.TRUE:
          return {kind: "sync", value: true};
        case TAGS.FALSE:
          return {kind: "sync", value: false};
        case TAGS.SMALLINT:
          return {kind: "sync", value: smallNumber};
        case TAGS.SMALLNEGINT:
          return {kind: "sync", value: -smallNumber};
        case TAGS.LONGINT:
          return {kind: "sync", value: r.varint()};
        case TAGS.LONGNEGINT:
          return {kind: "sync", value: -r.varint()};
        case TAGS.DOUBLE:
          return {kind: "sync", value: r.f64()};

        case TAGS.SMALLSTRING:
          return {kind: "sync", value: dec.decode(r.bytesNonCopy(smallNumber))};
        case TAGS.LONGSTRING:
          return {kind: "sync", value: dec.decode(r.bytesNonCopy(r.varint()))};

        case TAGS.SMALLARRAY:
          return readArray(smallNumber);
        case TAGS.LONGARRAY:
          return readArray(r.varint());

        case TAGS.SMALLOBJECT:
          return readObject(smallNumber);
        case TAGS.LONGOBJECT:
          return readObject(r.varint());

        case TAGS.SMALLSET:
          return readSet(smallNumber);
        case TAGS.LONGSET:
          return readSet(r.varint());

        case TAGS.SMALLMAP:
          return readMap(smallNumber);
        case TAGS.LONGMAP:
          return readMap(r.varint());

        case TAGS.IDREF: {
          const hash = r.bytes(HASH_LEN);
          return {kind: "async", promise: loadStoreItem(hash, path)};
        }
        default:
          throw new Error("unknown tag: 0x"+tag.toString(16)+"  path=" + path.join('.') + "  processedTag=0x"+processedTag.toString(16) + "  smallNumber="+smallNumber);
      }
    }

    async function loadStoreItem(hash: ID, path: string[]): Promise<any> {
      const binString = String.fromCharCode(...hash);
      const cachedValue = cache2.get(binString);
      if (cachedValue !== undefined) {
        return cachedValue;
      }
      let promise = cache3.get(binString);
      if (promise === undefined) {
        promise = (async () => {
          const tx = db.transaction(["store"], "readonly");
          const store = tx.objectStore("store");
          const storeItem = await wrap<StoreItem>(store.get(hash));
          if (!storeItem) {
            throw new Error("not found in store: " + hash.toHex() + "  path="+path.join('.'));
          }
          const value = await toAsync(deserialize(new ByteReader(storeItem.bf), path));
          if (typeof value === "object" && value !== null)
            cache2.set(binString, value);
          return value;
        })().finally(() => cache3.delete(binString));
        cache3.set(binString, promise);
      }
      return promise;
    }

    const result = deserialize(new ByteReader(rootBuf), []);
    if (result.kind === "sync")
      return result.value
    else
      return result.promise;
  }

  async function exportClosureSnapshot(rootBuf: Uint8Array<ArrayBuffer>) {
    // start DB transaction...
    const db = await dbPromise;
    const tx = db.transaction(["roots"], "readonly");
    const roots = tx.objectStore("roots");

    const rootItem = await wrap<RootItem>(roots.get(rootBuf));
    if (!rootItem) {
      throw new Error("no such root: " + rootBuf.toHex());
    }

    const storeSnapshot = new Map<string, StoreItem>();

    async function inner(deps: ID[]): Promise<undefined> {
      return Promise.all(deps.map(async hash => {
        const tx = db.transaction(["store"], "readonly");
        const store = tx.objectStore("store");
        const hex = hash.toHex();
        if (!storeSnapshot.has(hex)) {
          const storeItem = await wrap<StoreItem>(store.get(hash));
          if (!storeItem) throw new Error("not in store: " + hash.toHex());
          storeSnapshot.set(hex, storeItem);
          return inner(storeItem.dp);
        }
        return Promise.resolve();
      })).then();
    }
    await inner(rootItem.dp);
    return storeSnapshot;
  }

  return {put, forget, get, exportClosureSnapshot};
}


function serializeShortLong(w: ByteWriter, num: number, shortTag: keyof (typeof TAGS), longTag: keyof (typeof TAGS)) {
  if (num <= 0x0f) {
    w.u8(TAGS[shortTag] | num);
  }
  else {
    w.u8(TAGS[longTag]);
    w.varint(num);
  }
}

function serializeString(s: string, w: ByteWriter) {
  const buf = enc.encode(s);
  if (buf.byteLength <= 0x0f) {
    w.u8(TAGS.SMALLSTRING | buf.byteLength);
    w.bytes(buf);
  }
  else {
    w.u8(TAGS.LONGSTRING);
    w.varint(buf.byteLength);
    w.bytes(buf);
  }
}

function deserializeLongString(r: ByteReader) {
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

function toAsync<T>(v: SyncOrAsyncResult<T>): Promise<T> {
  if (v.kind === 'sync') return Promise.resolve(v.value);
  else return v.promise;
}

function strCmp(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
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

