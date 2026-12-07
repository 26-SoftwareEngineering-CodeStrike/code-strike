import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError } from '@codestrike/contracts/http'
import { createStudentApiClient } from '../src/api/client.ts'
import { toStatePanel } from '../src/api/error-presentation.ts'
import { applySession, clearSession, sessionStatus, sessionUser } from '../src/api/session.ts'
import { setLocale, t } from '../src/i18n/index.ts'

function setupStorage() {
  const storage = new Map()
  globalThis.uni = {
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: (key) => storage.delete(key),
  }
  return storage
}

test('B2 account security API methods send expected payloads and clear session on password change', async () => {
  const storage = setupStorage()
  try {
    const calls = []
    const api = createStudentApiClient({
      mode: 'api',
      transport: {
        async request(req) {
          calls.push(req)
          if (req.path === '/auth/password/change') return { message: 'Password changed. Sign in again.' }
          if (req.path === '/auth/email/code') return { message: 'Code sent.' }
          if (req.path === '/auth/email/verify') return { message: 'Email verified.' }
          if (req.path === '/auth/me') {
            return { id: 'u1', username: 'alice', role: 'Student', email: 'alice@campus.edu' }
          }
          if (req.path === '/auth/password/recovery/code') return { message: 'Recovery sent.' }
          if (req.path === '/auth/password/recovery') return { message: 'Password reset.' }
          throw new Error(`Unexpected request: ${req.path}`)
        },
      },
    })

    applySession({
      accessToken: 'tok-123',
      tokenType: 'bearer',
      expiresIn: 86400,
      user: { id: 'u1', username: 'alice', role: 'Student', email: null },
    })
    assert.equal(sessionStatus.value, 'authenticated')

    await api.requestEmailCode({ email: 'alice@campus.edu' })
    await api.verifyEmail({ email: 'alice@campus.edu', code: '123456' })
    assert.equal(sessionUser.value?.email, 'alice@campus.edu')

    await api.changePassword({ currentPassword: 'old-password-1', newPassword: 'new-password-1234' })
    assert.equal(sessionStatus.value, 'anonymous')
    assert.equal(sessionUser.value, null)
    assert.equal(storage.get('codestrike:access-token'), undefined)

    await api.requestPasswordRecoveryCode({ email: 'alice@campus.edu' })
    await api.recoverPassword({
      email: 'alice@campus.edu',
      code: '654321',
      newPassword: 'recovered-password-1234',
    })

    assert.deepEqual(
      calls.map((c) => `${c.method ?? 'GET'} ${c.path}`),
      [
        'POST /auth/email/code',
        'POST /auth/email/verify',
        'GET /auth/me',
        'POST /auth/password/change',
        'POST /auth/password/recovery/code',
        'POST /auth/password/recovery',
      ],
    )
  } finally {
    clearSession()
    delete globalThis.uni
  }
})

test('B2 account security methods refuse mock mode explicitly', async () => {
  const api = createStudentApiClient({ mode: 'mock' })
  for (const call of [
    () => api.changePassword({ currentPassword: 'a', newPassword: 'new-password-1234' }),
    () => api.requestEmailCode({ email: 'a@b.edu' }),
    () => api.verifyEmail({ email: 'a@b.edu', code: '123456' }),
    () => api.requestPasswordRecoveryCode({ email: 'a@b.edu' }),
    () => api.recoverPassword({ email: 'a@b.edu', code: '123456', newPassword: 'new-password-1234' }),
  ]) {
    await assert.rejects(call, (err) => err instanceof ApiError && err.code === 'NOT_AVAILABLE_IN_MOCK_MODE')
  }
})

test('B2 community API exposes myPosts and myFavorites across paginated responses', async () => {
  const postA = { id: 'p1', revisionId: 'r1', competitionId: 'c1', username: 'alice', status: 'Approved', text: 'Fav post', links: [], imageIds: [], likes: 2, favorites: 1, createdAt: '2026-12-07T00:00:00Z' }
  const postB = { id: 'p2', revisionId: 'r2', competitionId: 'c1', username: 'alice', status: 'Pending', text: 'Draft post', links: [], imageIds: [], likes: 0, favorites: 0, createdAt: '2026-12-07T01:00:00Z' }

  const api = createStudentApiClient({
    mode: 'api',
    transport: {
      async request(req) {
        assert.equal(req.auth, 'required')
        if (req.path === '/me/favorites') return [postA]
        if (req.path === '/me/posts') return [postA, postB]
        throw new Error(`Unexpected path: ${req.path}`)
      },
    },
  })

  assert.ok(api.community)
  assert.deepEqual(await api.community.myFavorites(), [postA])
  assert.deepEqual(await api.community.myPosts(), [postA, postB])
})

test('B2 error presentation maps 503 EMAIL_UNAVAILABLE and 429 cleanly in en and zh-CN', () => {
  try {
    const smtpErr = new ApiError('SMTP delivery is not configured.', {
      kind: 'http',
      status: 503,
      code: 'EMAIL_UNAVAILABLE',
    })
    const rateErr = new ApiError('Wait before requesting another code.', {
      kind: 'http',
      status: 429,
      code: 'CODE_COOLDOWN',
    })

    setLocale('en')
    assert.equal(toStatePanel(smtpErr).title, 'Email delivery not configured')
    assert.match(toStatePanel(smtpErr).message, /SMTP email delivery is not configured/i)
    assert.equal(toStatePanel(rateErr).title, 'Too many attempts')
    assert.equal(t('login.forgotPassword'), 'Forgot password?')
    assert.equal(t('profile.hubSecurity'), 'Account security')

    setLocale('zh-CN')
    assert.equal(toStatePanel(smtpErr).title, '邮件服务未配置')
    assert.match(toStatePanel(smtpErr).message, /SMTP/)
    assert.equal(toStatePanel(rateErr).title, '操作过于频繁')
    assert.equal(toStatePanel(rateErr).message, '请求过于频繁，请稍候再获取验证码。')
    assert.equal(t('login.forgotPassword'), '忘记密码？')
    assert.equal(t('profile.hubSecurity'), '账号安全')
  } finally {
    setLocale('en')
  }
})
