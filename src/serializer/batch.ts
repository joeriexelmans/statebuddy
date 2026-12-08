export type Batch = ReturnType<typeof makeBatch>;

export function makeBatch() {
  const m = new Map<string, {hash: Uint8Array<ArrayBuffer>, buf: Uint8Array, deps: Uint8Array[], delta: number}>();
  function ensure(key: string, hash: Uint8Array<ArrayBuffer>, buf: Uint8Array, deps: Uint8Array[]) {
    return m.get(key) || (() => {
      const newEntry = {hash, buf, deps, delta: 0};
      m.set(key, newEntry);
      return newEntry;
    })();
  }
  function pin(hash: Uint8Array<ArrayBuffer>, buf: Uint8Array, deps: Uint8Array[], delta=1) {
    const key = hash.toHex();
    ensure(key, hash, buf, deps).delta += delta;
  }
  function unpin(hash: Uint8Array, delta=-1) {
    const key = hash.toHex();
    m.get(key)!.delta += delta;
  }
  return {pin, unpin, m};
}
