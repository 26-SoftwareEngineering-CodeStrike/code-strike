import type { TokenStore } from '@codestrike/contracts'

const ACCESS_TOKEN_KEY = 'codestrike:access-token'

/**
 * The token of the running session. Persistent storage is the durable copy;
 * this variable is the fallback that keeps the session usable when the platform
 * key/value store is unavailable, so a token is never silently lost.
 */
let memoryToken: string | null = null

/**
 * Set when a removal could not be written through to persistent storage. The
 * copy that is still sitting there is stale, so it must never be read back:
 * doing so would revive a signed-out session on the next read. A later
 * successful write clears the flag and makes persistent storage authoritative
 * again.
 */
let persistentCopyIsStale = false

function readPersistentToken(): string | null {
  if (typeof uni === 'undefined') return null
  try {
    const value = uni.getStorageSync(ACCESS_TOKEN_KEY)
    return typeof value === 'string' && value.length > 0 ? value : null
  } catch {
    return null
  }
}

/**
 * The student app keeps the bearer token in uni-app storage, which is
 * localStorage on H5 and the mini program key/value store on mp-weixin.
 *
 * Reads prefer the in-memory copy, because it is the one this session wrote and
 * it is the only copy that is guaranteed to reflect the latest `clear()`. The
 * persistent copy is consulted only when there is no in-memory token and no
 * removal is known to have failed.
 */
export function createUniTokenStore(): TokenStore {
  return {
    get() {
      if (memoryToken !== null) return memoryToken
      if (persistentCopyIsStale) return null
      return readPersistentToken()
    },
    set(token) {
      memoryToken = token
      if (typeof uni === 'undefined') return
      try {
        uni.setStorageSync(ACCESS_TOKEN_KEY, token)
        // The write landed, so the persistent copy is the current token again.
        persistentCopyIsStale = false
      } catch {
        // Storage can be unavailable; the token then stays in memory for this session only.
      }
    },
    clear() {
      memoryToken = null
      if (typeof uni === 'undefined') return
      try {
        uni.removeStorageSync(ACCESS_TOKEN_KEY)
        persistentCopyIsStale = false
      } catch {
        // The removal did not reach persistent storage, so the token that is
        // still stored there belongs to a session that has ended. Remember that
        // and never read it back.
        persistentCopyIsStale = true
      }
    },
  }
}

/** One store for the whole app, so every screen reads the same session. */
export const appTokenStore = createUniTokenStore()
