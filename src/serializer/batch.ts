export type Batch = ReturnType<typeof makeBatch>;

export function makeBatch() {
  const m = new Map<string, {bf: Uint8Array, dp: Set<string>, delta: number}>();
  function ensure(hash: string, bf: Uint8Array, dp: Set<string>) {
    return m.get(hash) || (() => {
      const newEntry = {hash, bf, dp, delta: 0};
      m.set(hash, newEntry);
      return newEntry;
    })();
  }
  function pin(hash: string, bf: Uint8Array, dp: Set<string>, delta=1) {
    ensure(hash, bf, dp).delta += delta;
  }
  return {pin, m};
}
