// import { blake3 } from '@noble/hashes/blake3.js';
// import { transformJSON } from "../util/json";
// import { ByteReader, ByteWriter, varint } from "./byte_writer_reader";
// import { arraysEqual } from '../util/is_equal';
// import { writeContents, writeHeader } from './write';
// import { TAGS } from './common';

// // performance parameters
// const RESERVE = 4096;

// const HASH_LEN = 32; // blake3

// type ID = Uint8Array<ArrayBuffer>;

// export type StoreItem = {
//   bf: Uint8Array<ArrayBuffer>, // data buffer
//   dp: ID[], // dependencies
//   rc: number, // reference count
// };
// // we do not store the data of root items, instead we use it as the key(!)
// type RootItem = {
//   dp: ID[], // dependencies
//   exp: Date, // expiry
// };

// function wrap<T>(req: IDBRequest<T>) {
//   return new Promise<T|undefined>((resolve, reject) => {
//     req.onsuccess = () => resolve(req.result);
//     req.onerror = () => reject(req.error);
//   });
// }

// export function makeStore(dbFactory: IDBFactory) {
//   const dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
//     const req = dbFactory.open("statebuddy", 1);
//     req.onupgradeneeded = () => {
//       req.result.createObjectStore("store");
//       req.result.createObjectStore("roots");
//     };
//     req.onsuccess = () => resolve(req.result);
//     req.onerror = () => reject(req.error);
//   });

//   const cache = new WeakMap<object, ID>(); // for storing
//   const cache2 = new WeakValueCache<object>(); // for loading
//   const cache3 = new Map<string, Promise<unknown>>; // also for loading

//   async function put(value: unknown, expiry: Date) {
//     async function write(value: unknown, path: string[]): Promise<[number, ID[]]> {
//       const posBefore = w.pos;

//       // const header = writeHeader(value, w, path);
//       // writeContents(header, value, w, path);
//       const ourDeps = [] as ID[];

//       // now that we've serialized ourselves, we know our own size:
//       const ourSize = w.pos - posBefore;
//       return [ourSize, ourDeps];
//     }

//     // recursive serialization function
//     async function pin(value: unknown, path: string[]): Promise<ID[]> {
//       if (typeof value === 'object' && value !== null) {
//         const cachedHash = cache.get(value);
//         if (cachedHash) {
//           // hash in cache -> store lookup
//           const storeItem = await wrap<StoreItem>(store.get(cachedHash));
//           if (storeItem) {
//             // inc refcount
//             await wrap(store.put({...storeItem, rc: storeItem.rc + 1}, cachedHash));
//             tx.addEventListener('complete', () => reused.push(path.join('.')));
//             // return existing hash
//             w.u8(TAGS.IDREF);
//             w.bytes(cachedHash);
//             return [cachedHash]; // you'll depend on me
//           }
//           console.warn("cached but not in store: ", value);
//         }
//       }
//       // hash not in cache -> recursively serialize
//       const [ourSize, ourDeps] = await write(value, path);
      
//       if (ourSize >= THRESHOLD) {
//         // we're too big -> create store entry for ourselves
//         const ourBuf = w.popLastBytes(ourSize); // "pop" ourselves from the "stack"
//         const ourHash = blake3(ourBuf);

//         // different JavaScript objects may have the same value (and thus, same hash)
//         const storeItem = await wrap<StoreItem>(store.get(ourHash));
//         if (storeItem) {
//           // a different object with same value already exists in store -> inc refcount
//           store.put({...storeItem, rc: storeItem.rc + 1}, ourHash);
//           tx.addEventListener('complete', () => reused.push(path.join('.')));
//           for (const dep of ourDeps) {
//             // undo pinning the deps
//             await unpin(store, dep);
//           }
//         }
//         else {
//           // create in store
//           store.put({
//             bf: ourBuf, 
//             dp: ourDeps,
//             rc: 1,
//           }, ourHash);
//           tx.addEventListener('complete', () => allocated.push(path.join('.')));
//         }
//         tx.addEventListener('complete', () => {
//           // WeakMap can only have objects as keys:
//           if (typeof value === 'object' && value !== null)
//             cache.set(value, ourHash);
//         });
//         w.u8(TAGS.IDREF);
//         w.bytes(ourHash);
//         return [ourHash];
//       }
//       // otherwise ...
//       return ourDeps;
//     }

//     // start DB transaction...
//     const db = await dbPromise;
//     const tx = db.transaction(["store", "roots"], "readwrite");
//     const store = tx.objectStore("store");
//     const roots = tx.objectStore("roots");
//     const w = new ByteWriter(RESERVE);
//     const allocated = [] as string[];
//     const reused = [] as string[];

//     try {
//       const deps = await pin(value, []); // <-- writes w.buf
//       const ourBuf = w.buf.slice(0, w.pos);
//       const rootItem = await wrap<RootItem>(roots.get(ourBuf));
//       if (rootItem) {
//         // root already existed ->
//         // we unnecessarily incremented refcounts on our deps
//         for (const d of deps) {
//           // i think we have to do it sequentially here, or the many concurrent reads/writes will get completely tangled up
//           await unpin(store, d);
//         }
//       }
//       roots.put({
//           dp: deps,
//           exp: expiry,
//         } as RootItem,
//         ourBuf,
//       );
      
//       return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
//         tx.addEventListener('complete', () => {
//           console.log({allocated, reused});
//           resolve(ourBuf);
//         });
//         tx.onerror = () => reject(tx.error);
//         tx.onabort = () => reject('aborted');
//       });
//     } catch (e) {
//       tx.abort();
//       throw e;
//     }
//   }

//   async function unpin(store: IDBObjectStore, hash: ID) {
//     const storeItem = await wrap<StoreItem>(store.get(hash));
//     if (!storeItem) {
//       console.warn("no such store item");
//       return;
//     }
//     if (storeItem.rc === 1) {
//       for (const dep of storeItem.dp) {
//         await unpin(store, dep);
//       }
//       store.delete(hash);
//     }
//     else {
//       await wrap(store.put({
//         ...storeItem,
//         rc: storeItem.rc - 1,
//       } as StoreItem, hash));
//     }
//   }
//   async function forget(rootBuf: Uint8Array<ArrayBuffer>) {
//     // start DB transaction...
//     const db = await dbPromise;
//     const tx = db.transaction(["store", "roots"], "readwrite");
//     const store = tx.objectStore("store");
//     const roots = tx.objectStore("roots");

//     try {
//       const rootItem = await wrap<RootItem>(roots.get(rootBuf));
//       if (!rootItem) {
//         console.warn("no such root:", rootBuf);
//         return;
//       }
      
//       for (const dep of rootItem.dp) {
//         await unpin(store, dep);
//       }

//       roots.delete(rootBuf);

//       return new Promise((resolve, reject) => {
//         tx.addEventListener('complete', resolve);
//         tx.onerror = () => reject(tx.error);
//         tx.onabort = () => reject('aborted');
//       })
//     }
//     catch (e) {
//       tx.abort();
//       throw e;
//     }
//   }

//   async function get(rootBuf: Uint8Array<ArrayBuffer>): Promise<unknown> {
//     // start DB transaction...
//     const db = await dbPromise;
//     const tx = db.transaction(["roots"], "readonly");
//     const roots = tx.objectStore("roots");

//     const rootItem = await wrap<RootItem>(roots.get(rootBuf));
//     if (!rootItem) {
//       throw new Error("no such root: " + rootBuf.toHex());
//     }

//     // parsing the bytes is synchronous and sequential.
//     // store lookups (hash dereferencing) is asynchronous and can happen concurrently.
//     function deserialize(r: ByteReader, path: string[]): SyncOrAsyncResult<any> {
//       const tag = r.u8();
//       const processedTag = (tag > 0x0f) ? (tag & 0xf0) : tag;
//       const smallNumber = tag & 0x0f;

//       const readArray = (len: number) => {
//         return syncOrAsync(promises => {
//           const arr = new Array(len);
//           for (let i=0; i<len; i++) {
//             const child = deserialize(r, [...path, i.toString()]);
//             if (child.kind === "sync") {
//               arr[i] = child.value;
//             }
//             else {
//               promises.push(child.promise.then(v => arr[i] = v));
//             }
//           }
//           return arr;
//         });
//       }
//       const readObject = (len: number) => {
//         return syncOrAsync(promises => {
//           const res = {} as {[key: string]: any};
//           for (let i=0; i<len; i++) {
//             const key = deserializeLongString(r);
//             const val = deserialize(r, [...path, key]);
//             if (val.kind === "sync") {
//               if (key === "__proto__")
//                 throw new Error("refusing to set __proto__ property!");
//               res[key] = val.value;
//             }
//             else {
//               promises.push(val.promise.then(val => res[key] = val));
//             }
//           }
//           return res;
//         });
//       }
//       const readSet = (len: number) => {
//         return syncOrAsync(promises => {
//           const set = new Set();
//           for (let i=0; i<len; i++) {
//             const child = deserialize(r, [...path, i.toString()]);
//             if (child.kind === "sync")
//               set.add(child.value);
//             else
//               promises.push(child.promise.then(v => set.add(v)));
//           }
//           return set;
//         })
//       }
//       const readMap = (len: number) => {
//         return syncOrAsync(promises => {
//           const map = new Map<string, any>();
//           for (let i=0; i<len; i++) {
//             const key = deserializeLongString(r);
//             const child = deserialize(r, [...path, key]);
//             if (child.kind === "sync")
//               map.set(key, child.value)
//             else
//               promises.push(child.promise.then(val => map.set(key, val)));
//           }
//           return map;
//         })
//       }

//       // switch (processedTag) {
//       //   case TAGS.NULL:
//       //     return {kind: "sync", value: null};
//       //   case TAGS.UNDEFINED:
//       //     return {kind: "sync", value: undefined};
//       //   case TAGS.TRUE:
//       //     return {kind: "sync", value: true};
//       //   case TAGS.FALSE:
//       //     return {kind: "sync", value: false};
//       //   case TAGS.SMALL_INT:
//       //     return {kind: "sync", value: smallNumber};
//       //   case TAGS.SMALL_NEGINT:
//       //     return {kind: "sync", value: -smallNumber};
//       //   case TAGS.BIG_INT:
//       //     return {kind: "sync", value: r.varint()};
//       //   case TAGS.BIG_NEGINT:
//       //     return {kind: "sync", value: -r.varint()};
//       //   case TAGS.DOUBLE:
//       //     return {kind: "sync", value: r.f64()};

//       //   case TAGS.SHORT_STRING:
//       //     return {kind: "sync", value: dec.decode(r.bytesNonCopy(smallNumber))};
//       //   case TAGS.LONG_STRING:
//       //     return {kind: "sync", value: dec.decode(r.bytesNonCopy(r.varint()))};

//       //   case TAGS.SHORT_ARRAY:
//       //     return readArray(smallNumber);
//       //   case TAGS.LONG_ARRAY:
//       //     return readArray(r.varint());

//       //   case TAGS.NARROW_OBJECT:
//       //     return readObject(smallNumber);
//       //   case TAGS.WIDE_OBJECT:
//       //     return readObject(r.varint());

//       //   case TAGS.SMALL_SET:
//       //     return readSet(smallNumber);
//       //   case TAGS.BIG_SET:
//       //     return readSet(r.varint());

//       //   case TAGS.SMALL_MAP:
//       //     return readMap(smallNumber);
//       //   case TAGS.BIG_MAP:
//       //     return readMap(r.varint());

//       //   case TAGS.IDREF: {
//       //     const hash = r.bytes(HASH_LEN);
//       //     return {kind: "async", promise: loadStoreItem(hash, path)};
//       //   }
//       //   default:
//       //     throw new Error("unknown tag: 0x"+tag.toString(16)+"  path=" + path.join('.') + "  processedTag=0x"+processedTag.toString(16) + "  smallNumber="+smallNumber);
//       // }
//       return {kind: "sync", value: null};
//     }

//     // async function loadStoreItem(hash: ID, path: string[]): Promise<unknown> {
//     //   const binString = String.fromCharCode(...hash);
//     //   const cachedValue = cache2.get(binString);
//     //   if (cachedValue !== undefined) {
//     //     return cachedValue;
//     //   }
//     //   let promise = cache3.get(binString);
//     //   if (promise === undefined) {
//     //     promise = (async () => {
//     //       const tx = db.transaction(["store"], "readonly");
//     //       const store = tx.objectStore("store");
//     //       const storeItem = await wrap<StoreItem>(store.get(hash));
//     //       if (!storeItem) {
//     //         throw new Error("not found in store: " + hash.toHex() + "  path="+path.join('.'));
//     //       }
//     //       const value = await toAsync(deserialize(new ByteReader(storeItem.bf), path));
//     //       if (typeof value === "object" && value !== null)
//     //         cache2.set(binString, value);
//     //       return value;
//     //     })().finally(() => cache3.delete(binString));
//     //     cache3.set(binString, promise);
//     //   }
//     //   return promise;
//     // }

//     const result = deserialize(new ByteReader(rootBuf), []);
//     if (result.kind === "sync")
//       return result.value
//     else
//       return result.promise;
//   }

//   async function exportClosureSnapshot(rootBuf: Uint8Array<ArrayBuffer>) {
//     // start DB transaction...
//     const db = await dbPromise;
//     const tx = db.transaction(["roots"], "readonly");
//     const roots = tx.objectStore("roots");

//     const rootItem = await wrap<RootItem>(roots.get(rootBuf));
//     if (!rootItem) {
//       throw new Error("no such root: " + rootBuf.toHex());
//     }

//     const storeSnapshot = new Map<string, StoreItem>();

//     async function inner(deps: ID[]): Promise<undefined> {
//       return Promise.all(deps.map(async hash => {
//         const tx = db.transaction(["store"], "readonly");
//         const store = tx.objectStore("store");
//         const hex = hash.toHex();
//         if (!storeSnapshot.has(hex)) {
//           const storeItem = await wrap<StoreItem>(store.get(hash));
//           if (!storeItem) throw new Error("not in store: " + hash.toHex());
//           storeSnapshot.set(hex, storeItem);
//           return inner(storeItem.dp);
//         }
//         return Promise.resolve();
//       })).then();
//     }
//     await inner(rootItem.dp);
//     return storeSnapshot;
//   }

//   return {put, forget, get, exportClosureSnapshot};
// }

// // Like WeakMap, but instead of the keys, it's the values that are allowed to be garbage-collected.
// class WeakValueCache<V extends object> {
//   private map = new Map<string, WeakRef<V>>();
//   private registry = new FinalizationRegistry<string>(key => {
//     // The object died. Only delete if the entry wasn't replaced in the meantime.
//     const ref = this.map.get(key);
//     if (ref && ref.deref() === undefined) this.map.delete(key);
//   });

//   get(key: string): V | undefined {
//     return this.map.get(key)?.deref();
//   }

//   set(key: string, value: V) {
//     this.map.set(key, new WeakRef(value));
//     this.registry.register(value, key);
//   }
// }

// type SyncOrAsyncResult<T> =
//      {kind: "sync", value: T}
//    | {kind: "async", promise: Promise<T>};

// function syncOrAsync<T>(fn: (promises: Promise<any>[]) => any): SyncOrAsyncResult<T> {
//   const promises = [] as Promise<any>[];
//   const res = fn(promises);
//   if (promises.length) {
//     return {kind: "async",  promise: (async () => {
//       await Promise.all(promises);
//       return res;
//     })()}
//   }
//   else {
//     return {kind: "sync", value: res};
//   }
// }

// function toAsync<T>(v: SyncOrAsyncResult<T>): Promise<T> {
//   if (v.kind === 'sync') return Promise.resolve(v.value);
//   else return v.promise;
// }


// // see if it works ...

// // const store = makeStore(fakeIndexedDB);

// // const twoWeeks = new Date();
// // twoWeeks.setDate(twoWeeks.getDate() + 14);

// // const t = "sdlkfjsdfklsdjfasdkljgsdf;kgljawer;gokjhasdfg;jkadfhgna;kjglhsd;klgajhdfng;klsdfgjhn;sdfklgjasdf;gkljadsfgkl;jfhdgn;iaoerujhngb;eiorfnaerogjhnerp;iugbhnoarep;uhniogoawegjhop;iewgnheroi;gjhnaeodgp;hnweop;giawep;ogijsdhgp;ioahsdfgioup;aerjghiop;egjhniop;awgjhnaop;iegjhopadvijasdfgvkl;adjnfmg;kljeragnop;riagjhndf;klvbgjfadgjhkl;asiopuerjgh9pre8tuywse489ugyjhseroi;gujhp[0s98[u4jhe9p[8ujh53r9phys8ujrtgy9p3r4ujtypg9[uj8as34gy[90jaswe49p[gjh8asz3gyh9uje34rgty9p0jas4ur30gyh[ja4s3r[gyh0uja5s[0ytgujhaser[gjhna[03ghyjna3904[tguj49ug0yj9[034eutg9[0a34tgua9[043tgujae49[0ptuj49[tg0uja4[09tguja349[0tguj9[0a43tguja9[03wtguja349[0tguf9[0a34tgujf[0a9w3tgfuj9[094tguj[094etfg09[a4w3tguj[90wtguj4tg90uj";

// // const a = await store.put({x: 1, y: 2, t}, twoWeeks);
// // const b = await store.put({a: 99, t}, twoWeeks);

// // console.log(await store.get(a));
// // console.log(await store.get(b));

