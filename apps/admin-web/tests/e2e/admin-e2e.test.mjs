import assert from 'node:assert/strict'
import test from 'node:test'
import { createAdminApiClient } from '../../src/api/client.ts'
import { createAdminHttpTransport } from '../../src/api/http-transport.ts'
import { findRevision } from '../revision-lookup.mjs'

/**
 * T6 live end-to-end tests. Drives the real admin-web API client against the
 * running FastAPI backend and MySQL 8.4 database: admin login, non-admin
 * rejection + revocation, live /dashboard counts, /admin/competitions CRUD,
 * unified moderation queues (Content / Competition / Recruitment), protected
 * binary image preview, and logout revocation.
 */

const baseUrl = process.env.CODE_STRIKE_API_BASE_URL ?? 'http://127.0.0.1:8000/api/v1'
const adminUsername =
  process.env.CODESTRIKE_ADMIN_USERNAME ?? process.env.CODE_STRIKE_ADMIN_USERNAME ?? ''
const adminPassword =
  process.env.CODESTRIKE_ADMIN_PASSWORD ?? process.env.CODE_STRIKE_ADMIN_PASSWORD ?? ''

const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAFAAAABACAIAAAACpWdhAAAAgElEQVR42u3PQQ2AMBQFwarAB8EKeEBLNSCEEEzhgFbCO/5kkhWw05b1iNr6E7XfV9T3nlHpfwMGBgYGBgYGBgYGBgYGHuDqgPQfGBgYGBgYGBgYGBgYGHiCqwPSf2BgYGBgYGBgYGBgYGDgCa4OSP+BgYGBgYGBgYGBgYGBgUc/CeYRtAQ6InUAAAAASUVORK5CYII='

function makeAdminClient() {
  let token = null
  const tokenStore = {
    get: () => token,
    set: (value) => { token = value },
    clear: () => { token = null },
  }
  const transport = createAdminHttpTransport({
    baseUrl,
    getToken: () => tokenStore.get(),
  })
  const api = createAdminApiClient({ mode: 'api', transport, tokenStore })
  return { api, tokenStore }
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
const skip =
  online && adminUsername && adminPassword
    ? false
    : `Requires running API at ${baseUrl} and admin credentials in environment.`

test('admin client rejects and revokes student logins, authenticates admins and manages competitions', { skip }, async () => {
  // 1. Register a student and confirm admin client rejects & revokes the issued token.
  const studentName = `t6_stu_${Date.now().toString(36)}`
  const studentPass = `T6-Stu-${Date.now().toString(36)}!`
  await rawJson('/auth/register', { method: 'POST', body: { username: studentName, password: studentPass } })

  const { api, tokenStore } = makeAdminClient()
  await assert.rejects(
    () => api.signIn({ username: studentName, password: studentPass }),
    /administrator/i,
  )
  assert.equal(tokenStore.get(), null)

  // 2. Real administrator login and /auth/me session restoration.
  const user = await api.signIn({ username: adminUsername, password: adminPassword })
  assert.equal(user.role, 'Admin')
  assert.ok(tokenStore.get())

  const fresh = makeAdminClient()
  fresh.tokenStore.set(tokenStore.get())
  const restored = await fresh.api.restoreSession()
  assert.equal(restored.username, adminUsername)
  assert.equal(restored.role, 'Admin')

  // 3. Dashboard metrics load cleanly.
  const dash = await api.getDashboard()
  assert.equal(typeof dash.competitionCount, 'number')
  assert.equal(typeof dash.moderationCount, 'number')

  // 4. Create unpublished competition, search via /admin/competitions, publish via PATCH, then DELETE.
  const title = `T6 Admin Live Cup ${Date.now().toString(36)}`
  const created = await api.createCompetition({
    title,
    category: 'Security',
    description: 'Draft competition from T6/T8 live E2E.',
    registrationDeadline: '2029-06-01T12:00:00Z',
    eligibilityRules: 'University students',
    maxTeamSize: 4,
    officialSourceUrl: 'https://example.org/t6-live',
    coverImage: null,
    published: false,
  })
  assert.equal(created.published, false)

  const found = await api.listCompetitions(title, 0, 20)
  assert.equal(found.some((item) => item.id === created.id), true)

  const published = await api.updateCompetition(created.id, { published: true })
  assert.equal(published.published, true)

  await api.deleteCompetition(created.id)
  const afterDelete = await api.listCompetitions(title, 0, 20)
  assert.equal(afterDelete.some((item) => item.id === created.id), false)

  // 5. Sign out revokes token on server.
  const revokedToken = tokenStore.get()
  await api.signOut()
  assert.equal(tokenStore.get(), null)
  const revokedCheck = await fetch(`${baseUrl}/dashboard`, {
    headers: { Authorization: `Bearer ${revokedToken}` },
  })
  assert.equal(revokedCheck.status, 401)
})

test('admin moderation API reviews Content, Competition submission and Recruitment queues with protected images', { skip }, async () => {
  const { api, tokenStore } = makeAdminClient()
  await api.signIn({ username: adminUsername, password: adminPassword })

  let skills = await rawJson('/skills')
  if (!skills.length) {
    skills = [
      await rawJson('/skills', {
        method: 'POST',
        token: tokenStore.get(),
        body: { name: 'Python' },
      }),
    ]
  }

  const comp = await api.createCompetition({
    title: `T6 Moderation Cup ${Date.now().toString(36)}`,
    category: 'Systems',
    description: 'Competition hosting T6 moderation queue E2E checks.',
    registrationDeadline: '2029-06-01T12:00:00Z',
    eligibilityRules: 'Enrolled students',
    maxTeamSize: 4,
    officialSourceUrl: 'https://example.org/t6-mod',
    coverImage: null,
    published: true,
  })

  // Provision a complete student to create a post (with PNG), a recruitment, and a competition submission.
  const studentAuth = await rawJson('/auth/register', {
    method: 'POST',
    body: {
      username: `t6_author_${Date.now().toString(36)}`,
      password: `T6-Auth-${Date.now().toString(36)}!`,
    },
  })
  const studentToken = studentAuth.accessToken
  await rawJson('/profiles/me', {
    method: 'PATCH',
    token: studentToken,
    body: {
      name: 'Moderation Author',
      college: 'Computer Science',
      major: 'Software Engineering',
      academicYear: '2026',
      sex: 'Unspecified',
      briefCv: 'Testing admin moderation queues.',
      wechatId: 't6_author_wx',
      skillIds: [skills[0].id],
    },
  })

  const post = await rawJson(`/competitions/${comp.id}/posts`, {
    method: 'POST',
    token: studentToken,
    body: {
      text: 'Admin preview test post',
      links: [],
      images: [{ dataBase64: SAMPLE_PNG_BASE64 }],
    },
  })
  const team = await rawJson('/teams', {
    method: 'POST',
    token: studentToken,
    body: {
      competitionId: comp.id,
      name: 'Moderation Squad',
      summary: 'Testing recruitment moderation queue.',
      capacity: 3,
      skillIds: [skills[0].id],
      submitRecruitment: true,
    },
  })
  const submission = await rawJson('/competition-submissions', {
    method: 'POST',
    token: studentToken,
    body: {
      title: `Submitted Cup ${Date.now().toString(36)}`,
      category: 'Robotics',
      description: 'Testing admin competition submission queue.',
      registrationDeadline: '2029-07-01T12:00:00Z',
      eligibilityRules: 'Students',
      maxTeamSize: 4,
      officialSourceUrl: 'https://example.org/t6-sub',
      coverImage: null,
    },
  })

  // 1. Content queue: load detail, fetch protected binary PNG via getPostImage, approve, then remove.
  const postItem = await findRevision(api, 'Content', 'Pending', post.revisionId)
  assert.ok(postItem)
  const postDetail = await api.getRevision(postItem)
  assert.equal(postDetail.proposed.imageIds.length, 1)
  const blob = await api.getPostImage(postDetail.proposed.imageIds[0])
  assert.equal(blob.type, 'image/png')
  assert.ok(blob.size > 0)

  await api.decide(postItem, 'Approve', '')
  const approvedPost = await findRevision(api, 'Content', 'Approved', post.revisionId)
  assert.ok(approvedPost)
  await api.decide(approvedPost, 'Remove', 'Cleanup after E2E verification')

  // 2. Competition submission queue: reject with reason.
  const subItem = await findRevision(api, 'Competition', 'Pending', submission.revisionId)
  assert.ok(subItem)
  await api.decide(subItem, 'Reject', 'Duplicate test submission')

  // 3. Recruitment queue: approve then delist (Remove).
  const recItem = await findRevision(api, 'Recruitment', 'Pending', team.revision.id)
  assert.ok(recItem)
  await api.decide(recItem, 'Approve', '')
  const recApproved = await findRevision(api, 'Recruitment', 'Approved', team.revision.id)
  assert.ok(recApproved)
  await api.decide(recApproved, 'Remove', '')

  await api.signOut()
})

test('admin skill catalog creates and renames skills without breaking existing references', { skip }, async () => {
  const { api } = makeAdminClient()
  await api.signIn({ username: adminUsername, password: adminPassword })

  const stamp = Date.now().toString(36)
  const originalName = `B3 Skill ${stamp}`
  const renamedName = `B3 Renamed ${stamp}`

  // 1. Listing returns the catalog shape the admin client depends on.
  const catalog = await api.listSkills()
  assert.ok(Array.isArray(catalog))
  assert.ok(catalog.length > 0)
  assert.ok(catalog.every((skill) => typeof skill.id === 'string' && typeof skill.name === 'string'))

  // 2. Creation returns the new skill, and duplicates are refused case-insensitively.
  const created = await api.createSkill({ name: originalName })
  assert.equal(created.name, originalName)
  assert.ok(created.id)
  assert.ok((await api.listSkills()).some((skill) => skill.id === created.id))

  await assert.rejects(
    api.createSkill({ name: originalName.toUpperCase() }),
    (error) => error.status === 409 && error.code === 'SKILL_EXISTS',
  )
  await assert.rejects(
    api.createSkill({ name: '   ' }),
    (error) => error.status === 422,
  )

  // 3. A student profile and a team recruitment both reference the new skill.
  const competition = await api.createCompetition({
    title: `B3 Catalog Cup ${stamp}`,
    category: 'Systems',
    description: 'Competition hosting B3 skill catalog reference checks.',
    registrationDeadline: '2029-08-01T12:00:00Z',
    eligibilityRules: 'Enrolled students',
    maxTeamSize: 4,
    officialSourceUrl: 'https://example.org/b3-catalog',
    coverImage: null,
    published: true,
  })

  const student = await rawJson('/auth/register', {
    method: 'POST',
    body: { username: `b3_stu_${stamp}`, password: `B3-Stu-${stamp}!` },
  })
  const studentToken = student.accessToken
  await rawJson('/profiles/me', {
    method: 'PATCH',
    token: studentToken,
    body: {
      name: 'Catalog Student',
      college: 'Computer Science',
      major: 'Software Engineering',
      academicYear: '2026',
      sex: 'Unspecified',
      briefCv: 'Referencing a skill that will be renamed.',
      wechatId: `b3_wx_${stamp}`,
      skillIds: [created.id],
    },
  })
  const team = await rawJson('/teams', {
    method: 'POST',
    token: studentToken,
    body: {
      competitionId: competition.id,
      name: `B3 Squad ${stamp}`,
      summary: 'Recruitment referencing a skill that will be renamed.',
      capacity: 3,
      skillIds: [created.id],
      submitRecruitment: true,
    },
  })

  const profileBefore = await rawJson('/profiles/me', { token: studentToken })
  assert.deepEqual(profileBefore.skills, [{ id: created.id, name: originalName }])
  const teamBefore = await rawJson(`/teams/${team.id}`, { token: studentToken })
  assert.deepEqual(teamBefore.skills, [{ id: created.id, name: originalName }])

  // 4. Renaming keeps the id, so every existing reference stays valid (AC-08).
  const renamed = await api.updateSkill(created.id, { name: renamedName })
  assert.equal(renamed.id, created.id)
  assert.equal(renamed.name, renamedName)

  const profileAfter = await rawJson('/profiles/me', { token: studentToken })
  assert.deepEqual(profileAfter.skills, [{ id: created.id, name: renamedName }])
  const teamAfter = await rawJson(`/teams/${team.id}`, { token: studentToken })
  assert.deepEqual(teamAfter.skills, [{ id: created.id, name: renamedName }])

  // 5. The catalog serves the new name, and the pending revision still references the
  // same id. The moderation payload carries skill ids only, so the readable label is
  // asserted through the catalog; the admin console resolves it for display.
  const catalogAfter = await api.listSkills()
  assert.equal(catalogAfter.find((skill) => skill.id === created.id)?.name, renamedName)

  const recruitmentRevision = await findRevision(api, 'Recruitment', 'Pending', team.revision.id)
  assert.ok(recruitmentRevision)
  assert.deepEqual(recruitmentRevision.proposed.skillIds, [created.id])

  await api.signOut()
})
