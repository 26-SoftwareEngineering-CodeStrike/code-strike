import { ref } from 'vue'
import type { TokenDto, UserDto } from '@codestrike/contracts'
import { appTokenStore } from './token-store'
import { imageCache } from './image-cache'
import { clearUnreadCount } from './unread-state'

export type SessionStatus = 'anonymous' | 'authenticated'

/**
 * The signed-in student. The raw bearer token is never exposed here: it stays
 * in the platform storage and is only read by the transport when it builds a
 * request, so no screen can render or log it.
 */
export const sessionUser = ref<UserDto | null>(null)
export const sessionStatus = ref<SessionStatus>('anonymous')

export function hasStoredToken(): boolean {
  return appTokenStore.get() !== null
}

export function applySession(token: TokenDto): void {
  // A new token may belong to a different account, so no image of the previous one survives.
  imageCache.clear()
  // The unread count belongs to the account that just ended, and so does any
  // refresh still in flight for it.
  clearUnreadCount()
  appTokenStore.set(token.accessToken)
  sessionUser.value = token.user
  sessionStatus.value = 'authenticated'
}

export function applySessionUser(user: UserDto): void {
  if (sessionUser.value?.id !== user.id) {
    imageCache.clear()
    // A different account, or the first account of a restored session: any
    // unread refresh still running was issued for the previous identity.
    clearUnreadCount()
  }
  sessionUser.value = user
  sessionStatus.value = 'authenticated'
}

export function clearSession(): void {
  imageCache.clear()
  clearUnreadCount()
  appTokenStore.clear()
  sessionUser.value = null
  sessionStatus.value = 'anonymous'
}

export function isAuthenticated(): boolean {
  return sessionStatus.value === 'authenticated' && sessionUser.value !== null
}
