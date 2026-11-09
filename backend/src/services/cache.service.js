/**
 * In-memory TTL cache with LRU-ish eviction. Good enough for a single API
 * instance; swap for Redis (REDIS_URL) when running multiple replicas
 * (Phase 4 adds the Redis adapter for weather/analysis responses).
 */
export class TtlCache {
  constructor({ maxEntries = 1000 } = {}) {
    this.maxEntries = maxEntries;
    this.store = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      this.misses += 1;
      return undefined;
    }
    // refresh recency
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  set(key, value, ttlSeconds) {
    if (this.store.has(key)) this.store.delete(key);
    this.store.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    while (this.store.size > this.maxEntries) {
      this.store.delete(this.store.keys().next().value);
    }
    return value;
  }

  del(key) {
    this.store.delete(key);
  }

  /** Remove every key starting with prefix (used to invalidate after admin edits). */
  delPrefix(prefix) {
    for (const k of this.store.keys()) if (k.startsWith(prefix)) this.store.delete(k);
  }

  /** Return cached value or compute, store and return it. */
  async wrap(key, ttlSeconds, fn) {
    const cached = this.get(key);
    if (cached !== undefined) return cached;
    const value = await fn();
    return this.set(key, value, ttlSeconds);
  }

  clear() {
    this.store.clear();
  }

  stats() {
    return { entries: this.store.size, hits: this.hits, misses: this.misses };
  }
}

export const cache = new TtlCache({ maxEntries: 2000 });
export default cache;
