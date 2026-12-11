import assert from 'node:assert/strict'
import test from 'node:test'

/**
 * B4 end-to-end tests for competition discovery: the server-side `q` search,
 * the offset/limit paging the discovery page walks, and the deadline status the
 * backend computes. They drive the real student client against the running
 * FastAPI backend and the real MySQL database, read-only: no account, team or
 * competition is created, so the seeded catalog is never modified.
 *
 * Expects CODE_STRIKE_API_BASE_URL (default http://127.0.0.1:8000/api/v1).
 */

const baseUrl = process.env.CODE_STRIKE_API_BASE_URL ?? 'http://127.0.0.1:8000/api/v1'

const storage = new Map()
globalThis.uni = {
  getStorageSync: (key) => storage.get(key),
  setStorageSync: (key, value) => storage.set(key, value),
  removeStorageSync: (key) => storage.delete(key),
}

const { createStudentApiClient } = await import('../../src/api/client.ts')
const { createStudentHttpTransport } = await import('../../src/api/http-transport.ts')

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

const transport = createStudentHttpTransport({ baseUrl, adapter: fetchAdapter() })
const api = createStudentApiClient({ mode: 'api', transport })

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

/** Walks the catalog the way the discovery page does: until a short page. */
async function walkCatalog(query = '') {
  const all = []
  for (let page = 0; page < 50; page += 1) {
    const batch = await api.listCompetitions({ query, offset: page * 100, limit: 100 })
    all.push(...batch)
    if (batch.length < 100) return all
  }
  return all
}

test('the catalog is readable anonymously and pages without gaps or duplicates', { skip }, async () => {
  const first = await api.listCompetitions({ offset: 0, limit: 100 })
  const second = await api.listCompetitions({ offset: 100, limit: 100 })

  assert.equal(first.length > 0, true)
  assert.equal(first.length <= 100, true)
  const firstIds = new Set(first.map((item) => item.id))
  assert.equal(second.some((item) => firstIds.has(item.id)), false)

  const walked = await walkCatalog()
  assert.equal(walked.length >= first.length + second.length, true)
  assert.deepEqual(
    walked.slice(0, first.length).map((item) => item.id),
    first.map((item) => item.id),
  )
  assert.deepEqual(
    walked.slice(first.length, first.length + second.length).map((item) => item.id),
    second.map((item) => item.id),
  )
  assert.equal(new Set(walked.map((item) => item.id)).size, walked.length)
})

test('a repeated page request answers with the same rows in the same order', { skip }, async () => {
  const once = await api.listCompetitions({ offset: 0, limit: 25 })
  const twice = await api.listCompetitions({ offset: 0, limit: 25 })
  assert.deepEqual(
    once.map((item) => item.id),
    twice.map((item) => item.id),
  )
})

test('the q search narrows the catalog to matching titles', { skip }, async () => {
  const all = await walkCatalog()
  const sample = all.find((item) => item.title.length > 6)
  assert.ok(sample, 'the seeded catalog has at least one competition')
  // The client trims the keyword before sending it.
  const keyword = sample.title.slice(0, 6).trim()

  const matches = await api.listCompetitions({ query: keyword, limit: 100 })
  assert.equal(matches.length > 0, true)
  assert.equal(matches.length <= all.length, true)
  assert.equal(
    matches.every((item) => item.title.toLowerCase().includes(keyword.toLowerCase())),
    true,
  )
  assert.equal(matches.some((item) => item.id === sample.id), true)
})

test('a keyword that matches nothing answers with an empty page', { skip }, async () => {
  const matches = await api.listCompetitions({
    query: 'zzz-b4-no-such-competition-keyword',
    limit: 100,
  })
  assert.deepEqual(matches, [])
})

test('the search treats wildcards as literal characters', { skip }, async () => {
  const matches = await api.listCompetitions({ query: '%', limit: 100 })
  assert.deepEqual(matches, [])
})

test('a blank keyword is not sent, so the page stays unfiltered', { skip }, async () => {
  const unfiltered = await api.listCompetitions({ offset: 0, limit: 100 })
  const blank = await api.listCompetitions({ query: '   ', offset: 0, limit: 100 })
  assert.deepEqual(
    blank.map((item) => item.id),
    unfiltered.map((item) => item.id),
  )
})

test('paging inside a search is stable and complete', { skip }, async () => {
  const all = await walkCatalog()
  const sample = all[0]
  const keyword = sample.title.slice(0, 3).trim()

  const walked = await walkCatalog(keyword)
  assert.equal(walked.length > 0, true)
  assert.equal(new Set(walked.map((item) => item.id)).size, walked.length)
  assert.equal(
    walked.every((item) => item.title.toLowerCase().includes(keyword.toLowerCase())),
    true,
  )

  const head = await api.listCompetitions({ query: keyword, offset: 0, limit: 100 })
  assert.deepEqual(
    walked.slice(0, head.length).map((item) => item.id),
    head.map((item) => item.id),
  )
})

test('every row carries a server-computed deadline status that matches its deadline', { skip }, async () => {
  const all = await walkCatalog()
  const now = Date.now()

  for (const item of all) {
    assert.ok(
      item.deadlineStatus === 'BeforeDeadline' || item.deadlineStatus === 'AfterDeadline',
      `unexpected deadlineStatus ${item.deadlineStatus}`,
    )
    const deadline = Date.parse(item.registrationDeadline)
    assert.equal(Number.isNaN(deadline), false)
    // A row within a minute of now is left alone so clock skew cannot flake it.
    if (Math.abs(deadline - now) < 60_000) continue
    assert.equal(item.deadlineStatus, deadline > now ? 'BeforeDeadline' : 'AfterDeadline')
  }
})

test('the category facet of the complete catalog is a superset of any single page', { skip }, async () => {
  const first = await api.listCompetitions({ offset: 0, limit: 100 })
  const all = await walkCatalog()
  const pageCategories = new Set(first.map((item) => item.category))
  const completeCategories = new Set(all.map((item) => item.category))

  for (const category of pageCategories) {
    assert.equal(completeCategories.has(category), true)
  }
  assert.equal(completeCategories.size >= pageCategories.size, true)
})
