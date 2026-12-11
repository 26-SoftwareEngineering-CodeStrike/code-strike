import { ApiError } from '@codestrike/contracts/http'
import { locale, t, translateErrorDetail, type MessageKey } from '../i18n/index'

export interface ElementFeedback {
  type: 'success' | 'warning' | 'error' | 'info'
  message: string
}

const TITLE_KEYS: Record<number, MessageKey> = {
  401: 'error.401',
  403: 'error.403',
  404: 'error.404',
  409: 'error.409',
  422: 'error.422',
  503: 'error.503',
}

/** Reads `status` from an error that is not (or not yet) an `ApiError` instance. */
function readStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null
  const status = (error as { status?: unknown }).status
  return typeof status === 'number' ? status : null
}

/**
 * True for both rate-limit paths: the backend's own `RATE_LIMITED` application
 * error (status 429 with the JSON envelope) and the Nginx `limit_req` rejection,
 * which answers 429 with an HTML page so the transport falls back to the shared
 * status default instead of an envelope.
 */
export function isRateLimitedError(error: unknown): boolean {
  if (error instanceof ApiError) return error.status === 429 || error.code === 'RATE_LIMITED'
  return readStatus(error) === 429
}

/**
 * Maps a transport failure onto the Element Plus feedback shown to an
 * administrator. The backend message is kept whenever it exists.
 */
export function toElementFeedback(error: unknown): ElementFeedback {
  const sep = locale.value === 'zh-CN' ? '：' : '. '
  if (isRateLimitedError(error)) {
    // Rate limiting is a temporary, retryable condition and never an authentication
    // failure, so it stays a warning and no session is touched. The body is not
    // echoed: Nginx answers limit_req with an HTML page, so appending the detail
    // would show markup (or a bare status) instead of something an administrator
    // can act on.
    return { type: 'warning', message: `${t('error.429')}${sep}${t('error.429Hint')}` }
  }
  if (error instanceof ApiError) {
    const detail = translateErrorDetail(error)
    if (error.kind === 'timeout') {
      return { type: 'warning', message: `${t('error.timeout')}${sep}${detail}` }
    }
    if (error.kind === 'network') {
      return { type: 'error', message: `${t('error.network')}${sep}${detail}` }
    }
    const key = error.status ? TITLE_KEYS[error.status] : undefined
    const title = key ? t(key) : undefined
    return { type: 'error', message: title ? `${title}${sep}${detail}` : detail }
  }
  return {
    type: 'error',
    message: translateErrorDetail(error),
  }
}
