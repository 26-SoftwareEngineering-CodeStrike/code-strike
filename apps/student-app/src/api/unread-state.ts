import { ref } from 'vue'
import type { Ref } from 'vue'
import { currentTransportConfig } from '@codestrike/contracts'
import { ApiError } from '@codestrike/contracts/http'
import { createNotificationsApi } from './notifications'
import type { NotificationsApi } from './notifications'
import { createStudentHttpTransport } from './http-transport'
import { appTokenStore } from './token-store'

/** Routine refreshes are throttled to at least this long apart. */
const REFRESH_THROTTLE_MS = 15_000

/**
 * The single unread-notification count every screen reads.
 *
 * It is never derived from a list the app happens to hold: the value always
 * comes from the server's own `unreadCount`, which the inbox route reports
 * alongside `items`. `limit=1` therefore only keeps the payload small.
 */
export const unreadCount: Ref<number> = ref(0)

/**
 * Bumped by every session change. A response that was requested under an older
 * generation belongs to a session that has ended, so it is discarded instead of
 * being written back over the new account's count.
 */
let generation = 0

/** `Date.now()` of the last successful write, or 0 when nothing was read yet. */
let lastRefreshedAt = 0

/** The refresh every concurrent caller shares, so one screen cannot queue a second request. */
let inFlight: Promise<void> | null = null

/** Identifies the request that owns `inFlight`, so a superseded one cannot clear it. */
let inFlightOwner: object | null = null

/** Replaces the count with a server-reported value. */
export function setUnreadCount(next: number): void {
  unreadCount.value = Number.isFinite(next) && next > 0 ? Math.floor(next) : 0
}

/**
 * Drops the count and invalidates any refresh still in flight. This is what the
 * session lifecycle calls on logout, on an expired session and on an account
 * change, so a late answer can never restore the previous account's count.
 */
export function clearUnreadCount(): void {
  generation += 1
  inFlight = null
  inFlightOwner = null
  lastRefreshedAt = 0
  unreadCount.value = 0
}

/**
 * Optimistic local reset for a mark-all-read that has no server answer. The
 * throttle stamp moves forward so a routine refresh cannot undo it inside the
 * throttle window; a caller that knows the server state uses
 * `refreshUnreadCount({ force: true })` instead.
 */
export function markAllReadLocally(): void {
  unreadCount.value = 0
  lastRefreshedAt = Date.now()
}

/** The notifications API, or null where there is no backend to ask. */
function unreadApi(): NotificationsApi | null {
  const config = currentTransportConfig()
  // Mock mode serves no notifications, and outside the uni runtime there is no
  // request bridge, so there is nothing to read and nothing to throw.
  if (config.mode !== 'api' || typeof uni === 'undefined') return null
  return createNotificationsApi(
    createStudentHttpTransport({
      baseUrl: config.baseUrl,
      timeout: config.timeout,
      tokenStore: appTokenStore,
    }),
  )
}

/**
 * One request against the inbox route. It never rejects: a transport failure
 * leaves the previous value in place rather than reaching the render path of
 * the page that asked.
 */
async function runRefresh(
  api: NotificationsApi,
  requestedGeneration: number,
  owner: object,
): Promise<void> {
  try {
    // `limit=1` keeps the payload tiny; the count is the server's, not the page length.
    const inbox = await api.inbox(0, 1)
    if (requestedGeneration !== generation) return
    setUnreadCount(inbox.unreadCount)
    lastRefreshedAt = Date.now()
  } catch (error) {
    // The session is gone, so the count belongs to nobody and must not linger.
    if (error instanceof ApiError && error.status === 401) clearUnreadCount()
    // Every other failure keeps the last known value; a badge is never worth
    // breaking the page it sits on.
  } finally {
    if (inFlightOwner === owner) {
      inFlightOwner = null
      inFlight = null
    }
  }
}

/** Reads the server's unread count into the shared ref. */
export async function refreshUnreadCount(options: { force?: boolean } = {}): Promise<void> {
  const force = options.force === true
  const now = Date.now()
  if (!force && lastRefreshedAt !== 0 && now - lastRefreshedAt < REFRESH_THROTTLE_MS) return
  // A refresh that is already running answers this caller too.
  if (inFlight) return inFlight

  const api = unreadApi()
  if (!api) return
  if (appTokenStore.get() === null) return

  const owner = {}
  inFlightOwner = owner
  const request = runRefresh(api, generation, owner)
  inFlight = request
  return request
}
