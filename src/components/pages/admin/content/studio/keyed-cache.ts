/**
 * A small session cache of in-flight and finished loads, keyed by string. The same key is loaded
 * once however many callers ask; a failed load is forgotten so it can be tried again; the oldest
 * entries are dropped, and handed to `onEvict`, past the limit. Pure.
 */
export function createKeyedCache<T>({ limit = 32, onEvict }: { limit?: number; onEvict?: (value: T) => void } = {}) {
  const entries = new Map<string, Promise<T>>();
  function evict(key: string) {
    const entry = entries.get(key);
    entries.delete(key);
    if (entry && onEvict) void entry.then(onEvict, () => undefined);
  }
  return {
    get(key: string, load: () => Promise<T>): Promise<T> {
      const known = entries.get(key);
      if (known) {
        // Reading an entry makes it the most recent.
        entries.delete(key);
        entries.set(key, known);
        return known;
      }
      const request = load();
      entries.set(key, request);
      void request.catch(() => { if (entries.get(key) === request) entries.delete(key); });
      while (entries.size > limit) evict(entries.keys().next().value!);
      return request;
    },
    has: (key: string) => entries.has(key),
    get size() { return entries.size; },
  };
}
