export type Batch = ReturnType<typeof makeBatch>;

export function makeBatch() {
  const m = new Map<string, {buf: Uint8Array, deps: Set<string>, delta: number}>();
  function ensure(hash: string, buf: Uint8Array, deps: Set<string>) {
    return m.get(hash) || (() => {
      const newEntry = {hash, buf, deps, delta: 0};
      m.set(hash, newEntry);
      return newEntry;
    })();
  }
  function pin(hash: string, buf: Uint8Array, deps: Set<string>, delta=1) {
    // const key = hash.toHex();
    ensure(hash, buf, deps).delta += delta;
  }
  return {pin, m};
}
