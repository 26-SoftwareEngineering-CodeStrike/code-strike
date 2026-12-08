/**
 * Bounded in-memory cache for community images.
 *
 * The cache never answers on its own: an entry is only reused after the server has
 * revalidated it with `If-None-Match`, so a moderation removal or a permission change
 * takes effect on the very next read. `clear()` bumps the generation so a request that
 * was already in flight cannot repopulate the cache after a logout.
 */
export interface ImageCacheEntry {
  url: string
  etag: string | null
  bytes: number
}

export interface ImageCache {
  get(key: string): ImageCacheEntry | undefined
  set(key: string, entry: ImageCacheEntry): boolean
  delete(key: string): void
  clear(): void
  readonly size: number
  readonly bytes: number
  readonly generation: number
}

export const MAX_IMAGE_CACHE_ENTRIES = 20
export const MAX_IMAGE_CACHE_BYTES = 20 * 1024 * 1024

export interface ImageCacheOptions {
  maxEntries?: number
  maxBytes?: number
}

export function createImageCache(options: ImageCacheOptions = {}): ImageCache {
  const maxEntries = options.maxEntries ?? MAX_IMAGE_CACHE_ENTRIES
  const maxBytes = options.maxBytes ?? MAX_IMAGE_CACHE_BYTES
  // Map iteration order is insertion order, so the first key is always the oldest entry.
  const entries = new Map<string, ImageCacheEntry>()
  let accounted = 0
  let generation = 0

  return {
    get(key) {
      return entries.get(key)
    },
    set(key, entry) {
      if (entry.bytes > maxBytes) return false
      const previous = entries.get(key)
      if (previous) {
        accounted -= previous.bytes
        entries.delete(key)
      }
      entries.set(key, entry)
      accounted += entry.bytes
      // Evict oldest first until both limits hold; the newest entry is never evicted.
      for (const [oldest, value] of entries) {
        if (entries.size <= maxEntries && accounted <= maxBytes) break
        if (oldest === key) continue
        entries.delete(oldest)
        accounted -= value.bytes
      }
      return true
    },
    delete(key) {
      const previous = entries.get(key)
      if (!previous) return
      entries.delete(key)
      accounted -= previous.bytes
    },
    clear() {
      entries.clear()
      accounted = 0
      generation += 1
    },
    get size() {
      return entries.size
    },
    get bytes() {
      return accounted
    },
    get generation() {
      return generation
    },
  }
}

/** The cache shared by the community API and the session lifecycle. */
export const imageCache = createImageCache()
