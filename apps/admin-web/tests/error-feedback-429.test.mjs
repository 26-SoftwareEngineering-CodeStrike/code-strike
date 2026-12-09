import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError } from '@codestrike/contracts/http'
import { createAdminApiClient } from '../src/api/client.ts'
import { createAdminHttpTransport, createFetchAdapter } from '../src/api/http-transport.ts'
import { isRateLimitedError, toElementFeedback } from '../src/api/error-feedback.ts'
import { setLocale, t } from '../src/i18n/index.ts'

const NGINX_429_PAGE =
  '<html>\r\n<head><title>429 Too Many Requests</title></head>\r\n' +
  '<body>\r\n<center><h1>429 Too Many Requests</h1></center>\r\n<hr><center>nginx</center>\r\n</body>\r\n</html>\r\n'

function stubFetch(handler) {
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const result = handler(url, init) ?? {}
    const status = result.status ?? 200
    const body = result.body ?? ''
    const headers = result.headers ?? { 'content-type': 'application/json' }
    return new Response(body, { status, headers })
  }
  return {
    restore() {
      globalThis.fetch = original
    },
  }
}

function createSpyTokenStore(initial = 'admin-token') {
  const store = {
    value: initial,
    cleared: 0,
    get() {
      return this.value
    },
    set(token) {
      this.value = token
    },
    clear() {
      this.cleared += 1
      this.value = null
    },
  }
  return store
}

test('a structured RATE_LIMITED application error becomes friendly bilingual feedback', () => {
  const rateLimited = new ApiError('Too many attempts; retry after the current window.', {
    kind: 'http',
    status: 429,
    code: 'RATE_LIMITED',
  })
  try {
    assert.equal(isRateLimitedError(rateLimited), true)

    setLocale('en')
    const english = toElementFeedback(rateLimited)
    assert.equal(english.type, 'warning')
    assert.equal(
      english.message,
      'Too many requests. Too many attempts were made in a short time. Wait a moment, then try again.',
    )

    setLocale('zh-CN')
    const chinese = toElementFeedback(rateLimited)
    assert.equal(chinese.type, 'warning')
    assert.equal(chinese.message, '请求过于频繁：短时间内操作次数过多，请稍等片刻后再试。')
  } finally {
    setLocale('en')
  }
})

test('an Nginx 429 with a non-JSON HTML body is still readable and never echoed as markup', async () => {
  const stub = stubFetch(() => ({
    status: 429,
    body: NGINX_429_PAGE,
    headers: { 'content-type': 'text/html' },
  }))
  try {
    const transport = createAdminHttpTransport({
      baseUrl: 'http://127.0.0.1:8000/api/v1',
      adapter: createFetchAdapter(),
      getToken: () => 'admin-token',
    })

    await assert.rejects(
      () => transport.request({ path: '/auth/login', method: 'POST', body: { username: 'a' } }),
      (error) => {
        assert.ok(error instanceof ApiError)
        // The transport could not read an envelope, so it fell back to the shared default.
        assert.equal(error.status, 429)
        assert.equal(error.kind, 'http')
        assert.equal(error.code, 'RATE_LIMITED')
        assert.equal(isRateLimitedError(error), true)

        setLocale('en')
        const english = toElementFeedback(error)
        assert.equal(english.type, 'warning')
        assert.ok(english.message.length > 0)
        assert.equal(english.message.includes('<'), false)
        assert.equal(english.message.includes('nginx'), false)
        assert.equal(english.message.includes('429'), false)

        setLocale('zh-CN')
        const chinese = toElementFeedback(error)
        assert.equal(chinese.type, 'warning')
        assert.ok(chinese.message.length > 0)
        assert.equal(chinese.message.includes('<'), false)
        return true
      },
    )
  } finally {
    stub.restore()
    setLocale('en')
  }
})

test('a 429 keeps the session and is never mistaken for an authentication failure', async () => {
  const tokenStore = createSpyTokenStore('admin-token')
  const sessionChanges = []
  const transport = createAdminHttpTransport({
    baseUrl: 'http://127.0.0.1:8000/api/v1',
    adapter: async () => ({ statusCode: 429, data: NGINX_429_PAGE }),
    getToken: () => tokenStore.get(),
    onUnauthorized: () => tokenStore.clear(),
  })
  const api = createAdminApiClient({
    mode: 'api',
    transport,
    tokenStore,
    onSessionChange: (user) => sessionChanges.push(user),
  })

  // The mutation must reject: a rate-limited request is never reported as a success.
  await assert.rejects(
    () => api.createSkill({ name: 'Rust' }),
    (error) => {
      assert.ok(error instanceof ApiError)
      assert.equal(error.status, 429)
      assert.equal(error.isUnauthorized, false)
      assert.equal(error.isForbidden, false)
      return true
    },
  )

  assert.equal(tokenStore.cleared, 0, 'a 429 must not clear the stored token')
  assert.equal(tokenStore.get(), 'admin-token')
  assert.deepEqual(sessionChanges, [], 'a 429 must not sign the administrator out')

  const feedback = toElementFeedback(
    new ApiError('Too many requests. Try again later.', {
      kind: 'http',
      status: 429,
      code: 'RATE_LIMITED',
    }),
  )
  assert.equal(feedback.type, 'warning')
  assert.notEqual(feedback.type, 'success')
  assert.equal(feedback.message.includes(t('error.401')), false)
})

test('every rate-limit message is non-empty and locale appropriate in both locales', () => {
  const errors = [
    new ApiError('Too many attempts; retry after the current window.', {
      kind: 'http',
      status: 429,
      code: 'RATE_LIMITED',
    }),
    new ApiError('Too many requests. Try again later.', { kind: 'http', status: 429 }),
    { status: 429 },
  ]
  try {
    setLocale('en')
    for (const key of ['error.429', 'error.429Hint']) {
      const value = t(key)
      assert.ok(value, `${key} is empty in en`)
      assert.notEqual(value, key, `${key} is untranslated in en`)
    }
    const english = errors.map((error) => toElementFeedback(error).message)
    for (const message of english) {
      assert.ok(message.length > 0)
      assert.match(message, /too many attempts/i)
      assert.equal(/[一-鿿]/.test(message), false, 'English feedback must not contain Chinese')
    }

    setLocale('zh-CN')
    for (const key of ['error.429', 'error.429Hint']) {
      const value = t(key)
      assert.ok(value, `${key} is empty in zh-CN`)
      assert.notEqual(value, key, `${key} is untranslated in zh-CN`)
    }
    const chinese = errors.map((error) => toElementFeedback(error).message)
    for (const message of chinese) {
      assert.ok(message.length > 0)
      assert.match(message, /过于频繁|操作次数过多/)
      assert.equal(/[A-Za-z]{4,}/.test(message), false, 'Chinese feedback must not contain English')
    }

    assert.notEqual(english[0], chinese[0])
  } finally {
    setLocale('en')
  }
})

test('errors other than 429 keep the existing fallback behaviour', () => {
  try {
    setLocale('en')
    assert.deepEqual(toElementFeedback(new Error('plain failure')), {
      type: 'error',
      message: 'plain failure',
    })

    const conflict = new ApiError('A competition with active teams cannot be deleted.', {
      kind: 'http',
      status: 409,
      code: 'ACTIVE_TEAMS',
    })
    assert.equal(isRateLimitedError(conflict), false)
    assert.deepEqual(toElementFeedback(conflict), {
      type: 'error',
      message: 'Conflict. A competition with active teams cannot be deleted.',
    })

    const unauthorized = new ApiError('Invalid or expired session.', {
      kind: 'http',
      status: 401,
      code: 'UNAUTHENTICATED',
    })
    assert.equal(isRateLimitedError(unauthorized), false)
    assert.deepEqual(toElementFeedback(unauthorized), {
      type: 'error',
      message: 'Sign in required. Invalid or expired session.',
    })

    const timeout = new ApiError('The request timed out.', { kind: 'timeout', code: 'TIMEOUT' })
    assert.equal(toElementFeedback(timeout).type, 'warning')
    assert.equal(toElementFeedback(timeout).message, 'Request timed out. The request timed out.')

    const network = new ApiError('The service is unreachable.', {
      kind: 'network',
      code: 'NETWORK_ERROR',
    })
    assert.equal(toElementFeedback(network).type, 'error')

    setLocale('zh-CN')
    assert.deepEqual(toElementFeedback(conflict), {
      type: 'error',
      message: '状态冲突：该竞赛下仍有活跃队伍，无法删除。',
    })
  } finally {
    setLocale('en')
  }
})
