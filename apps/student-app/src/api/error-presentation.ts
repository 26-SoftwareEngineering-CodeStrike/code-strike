import { ApiError } from '@codestrike/contracts/http'
import { t, translateApiErrorMessage, type MessageKey } from '../i18n/index'

export interface StatePanelPresentation {
  title: string
  message: string
}

const TITLE_KEYS: Record<number, MessageKey> = {
  401: 'error.401',
  403: 'error.403',
  404: 'error.404',
  409: 'error.409',
  422: 'error.422',
  429: 'error.429',
  503: 'error.503',
}

/**
 * Maps a transport failure onto the two values `StatePanel` renders. The
 * backend message is kept whenever it exists so the screen explains the cause
 * in the server's own wording.
 */
export function toStatePanel(error: unknown): StatePanelPresentation {
  if (error instanceof ApiError) {
    if (error.code === 'EMAIL_UNAVAILABLE') {
      return {
        title: t('error.emailUnavailable'),
        message: t('error.emailUnavailableBody'),
      }
    }
    const message = translateApiErrorMessage(error)
    if (error.kind === 'timeout') {
      return { title: t('error.timeout'), message }
    }
    if (error.kind === 'network') {
      return { title: t('error.network'), message }
    }
    const key = error.status ? TITLE_KEYS[error.status] : undefined
    return { title: key ? t(key) : t('error.somethingWrong'), message }
  }
  return {
    title: t('error.somethingWrong'),
    message: translateApiErrorMessage(error),
  }
}
