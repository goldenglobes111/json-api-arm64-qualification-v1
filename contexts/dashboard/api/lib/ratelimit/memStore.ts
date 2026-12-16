const MAX_MEM_ENTRIES = 10000;

export interface MemEntry {
  count: number;
  windowResetAt: number;
  blockedUntil: number;
  violationCount: number;
  violationResetAt: number;
}

export function createInMemoryStore() {
  const cacheEntries = new Map<string, MemEntry>();
  function touch(key: string) {
    const v = cacheEntries.get(key);
    if (!v) return;
    cacheEntries.delete(key);
    cacheEntries.set(key, v);
  }
  function ensureLimit() {
    while (cacheEntries.size > MAX_MEM_ENTRIES) {
      const firstKey = cacheEntries.keys().next().value!;
      cacheEntries.delete(firstKey);
    }
  }
  return {
    get: (k: string) => {
      touch(k);
      return cacheEntries.get(k);
    },
    set: (k: string, v: MemEntry) => {
      cacheEntries.set(k, v);
      ensureLimit();
    },
    delete: (k: string) => cacheEntries.delete(k),
    entries: () => cacheEntries.entries(),
    size: () => cacheEntries.size,
    clear: () => cacheEntries.clear(),
  };
}

export type MemStore = ReturnType<typeof createInMemoryStore>;

export function triggerCleanup(memStore: MemStore): void {
  const now = Date.now();
  for (const [ip, entry] of memStore.entries()) {
    if (entry.windowResetAt <= now && entry.blockedUntil <= now && entry.violationResetAt <= now) memStore.delete(ip);
  }
}
