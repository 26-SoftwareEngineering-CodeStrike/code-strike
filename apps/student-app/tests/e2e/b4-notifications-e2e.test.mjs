import assert from 'node:assert/strict'
import test from 'node:test'

/**
 * B4 end-to-end tests for the notification read-all route and for the captain
 * rejection reason. They drive the real student client against the running
 * FastAPI backend and the real MySQL database.
 *
 * Expects CODE_STRIKE_API_BASE_URL (default http://127.0.0.1:8000/api/v1) and
 * CODE_STRIKE_ADMIN_USERNAME / CODE_STRIKE_ADMIN_PASSWORD (the
 * CODESTRIKE_-prefixed spelling is accepted too) for the moderation step.
 * Every identity is a fresh throwaway account, so the run never touches the
 * seeded data and never repeats a username inside the login rate-limit window.
 */

const baseUrl = process.env.CODE_STRIKE_API_BASE_URL ?? 'http://127.0.0.1:8000/api/v1'
const adminUsername =
  process.env.CODE_STRIKE_ADMIN_USERNAME ?? process.env.CODESTRIKE_ADMIN_USERNAME ?? ''
const adminPassword =
  process.env.CODE_STRIKE_ADMIN_PASSWORD ?? process.env.CODESTRIKE_ADMIN_PASSWORD ?? ''

const storage = new Map()
globalThis.uni = {
  getStorageSync: (key) => storage.get(key),
  setStorageSync: (key, value) => storage.set(key, value),
  removeStorageSync: (key) => storage.delete(key),
}

const { createStudentApiClient } = await import('../../src/api/client.ts')
const { createStudentHttpTransport } = await import('../../src/api/http-transport.ts')
const { appTokenStore } = await import('../../src/api/token-store.ts')
const { applySessionUser } = await import('../../src/api/session.ts')
const { unreadCount } = await import('../../src/api/unread-state.ts')

function uniqueId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`
}

function uniquePassword() {
  return `B4-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}!`
}

function fetchAdapter() {
  return async (request) => {
    const response = await fetch(request.url, {
      method: request.method,
      headers: request.header,
      body: request.data === undefined ? undefined : JSON.stringify(request.data),
    })
    const text = await response.text()
    return { statusCode: response.status, data: text ? JSON.parse(text) : null }
  }
}

/**
 * One client on the shared token store. The student client keeps the session in
 * that store, so switching identity means writing the next bearer token there,
 * which is exactly what signing in does in the app.
 */
const transport = createStudentHttpTransport({
  baseUrl,
  adapter: fetchAdapter(),
  tokenStore: appTokenStore,
})
const api = createStudentApiClient({ mode: 'api', transport })

function useIdentity(token) {
  appTokenStore.set(token.accessToken)
  applySessionUser(token.user)
}

async function rawJson(path, { method = 'GET', token, body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  const data = text ? JSON.parse(text) : null
  if (!response.ok) {
    throw new Error(`${method} ${path} failed (${response.status}): ${text}`)
  }
  return data
}

async function reachable() {
  try {
    const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(5000) })
    return response.ok
  } catch {
    return false
  }
}

const online = await reachable()
const skip = online
  ? false
  : `The CodeStrike API is not reachable at ${baseUrl}. Start the backend before running the B4 E2E tests.`
const skipAdmin =
  skip ||
  (!adminUsername || !adminPassword
    ? 'Set CODE_STRIKE_ADMIN_USERNAME and CODE_STRIKE_ADMIN_PASSWORD for the moderation step.'
    : false)

let adminToken = null
let captainToken = null
let applicantToken = null
let teamId = null
let applicationId = null
let skillName = null

test('the B4 notification identities register and complete their profiles', { skip }, async () => {
  const skills = await rawJson('/skills')
  assert.equal(skills.length > 0, true)
  const skillId = skills[0].id
  skillName = skills[0].name

  for (const [role, name] of [
    ['captain', 'B4 Captain'],
    ['applicant', 'B4 Applicant'],
  ]) {
    const token = await api.register({
      username: uniqueId('b4_notif'),
      password: uniquePassword(),
    })
    assert.equal(token.user.role, 'Student')
    useIdentity(token)
    await api.saveProfile({
      name,
      college: 'Computer Science',
      major: 'Software Engineering',
      academicYear: '3',
      sex: 'Unspecified',
      briefCv: 'Created by the B4 notification end-to-end suite.',
      wechatId: `${name.toLowerCase().replace(/\s+/g, '_')}_wx`,
      skillIds: [skillId],
    })
    if (role === 'captain') captainToken = token
    else applicantToken = token
  }
})

test('the administrator publishes a competition and approves the recruitment revision', { skip: skipAdmin }, async () => {
  const auth = await rawJson('/auth/login', {
    method: 'POST',
    body: { username: adminUsername, password: adminPassword },
  })
  adminToken = auth.accessToken

  const competition = await rawJson('/competitions', {
    method: 'POST',
    token: adminToken,
    body: {
      title: `B4 Notification Cup ${Date.now().toString(36)}`,
      category: 'Software',
      description: 'Created by the B4 notification end-to-end suite.',
      registrationDeadline: '2028-12-01T12:00:00Z',
      eligibilityRules: 'Enrolled students',
      maxTeamSize: 4,
      officialSourceUrl: 'https://example.org/b4-cup',
      coverImage: null,
      published: true,
    },
  })

  useIdentity(captainToken)
  const created = await api.createTeam({
    competitionId: competition.id,
    name: 'B4 Notify Squad',
    summary: 'Created by the B4 notification end-to-end suite.',
    capacity: 3,
    requiredSkills: [skillName],
    submitRecruitment: true,
  })
  assert.equal(created.ok, true, created.message)
  teamId = created.data.id

  const queue = await rawJson('/moderation/recruitments', { token: adminToken })
  const revision = queue.find((item) => item.teamId === teamId)
  assert.ok(revision, 'the submitted recruitment revision is in the moderation queue')
  await rawJson(`/moderation/recruitments/${revision.id}/decision`, {
    method: 'POST',
    token: adminToken,
    body: { decision: 'Approved' },
  })
})

test('a rejection reason reaches the applicant history and the applicant inbox', { skip: skipAdmin }, async () => {
  useIdentity(applicantToken)
  const applied = await api.applyToTeam(teamId)
  assert.equal(applied.ok, true, applied.message)
  applicationId = applied.data.id

  useIdentity(captainToken)
  const queue = await api.listCaptainApplications(teamId)
  assert.equal(queue.ok, true, queue.message)
  assert.equal(queue.data.some((item) => item.id === applicationId), true)

  const captainInbox = await api.notifications.inbox(0, 50)
  assert.equal(captainInbox.unreadCount >= 1, true)
  assert.equal(
    captainInbox.items.some((item) => item.event === 'NewApplication' && !item.isRead),
    true,
  )

  const reason = `B4 reason ${Date.now().toString(36)}`
  const rejected = await api.rejectApplication(applicationId, reason)
  assert.equal(rejected.ok, true, rejected.message)

  useIdentity(applicantToken)
  const history = await api.listMyApplications()
  assert.equal(history.ok, true, history.message)
  const record = history.data.find((item) => item.id === applicationId)
  assert.ok(record, 'the rejected application is in the applicant history')
  assert.equal(record.status, 'Rejected')
  assert.equal(record.reason, reason)

  const inbox = await api.notifications.inbox(0, 50)
  assert.equal(inbox.unreadCount >= 1, true)
  assert.equal(
    inbox.items.some((item) => item.event === 'ApplicationRejected' && !item.isRead),
    true,
  )
})

test('read-all marks every unread notification and reports both counts', { skip: skipAdmin }, async () => {
  useIdentity(applicantToken)
  const before = await api.notifications.inbox(0, 50)
  const unreadBefore = before.unreadCount
  assert.equal(unreadBefore >= 1, true)

  const result = await api.markAllNotificationsRead()
  assert.equal(result.updatedCount, unreadBefore)
  assert.equal(result.unreadCount, 0)
  // The client publishes the authoritative post-update count to the badge.
  assert.equal(unreadCount.value, 0)

  const after = await api.notifications.inbox(0, 50)
  assert.equal(after.unreadCount, 0)
  assert.equal(after.items.every((item) => item.isRead), true)

  const repeated = await api.markAllNotificationsRead()
  assert.equal(repeated.updatedCount, 0)
  assert.equal(repeated.unreadCount, 0)
})

test('an anonymous caller cannot mark notifications read', { skip }, async () => {
  const response = await fetch(`${baseUrl}/notifications/read-all`, { method: 'POST' })
  assert.equal(response.status, 401)
})
