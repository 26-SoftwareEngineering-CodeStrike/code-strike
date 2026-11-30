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

/**
 * Maps a transport failure onto the Element Plus feedback shown to an
 * administrator. The backend message is kept whenever it exists.
 */
export function toElementFeedback(error: unknown): ElementFeedback {
  const sep = locale.value === 'zh-CN' ? '：' : '. '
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
