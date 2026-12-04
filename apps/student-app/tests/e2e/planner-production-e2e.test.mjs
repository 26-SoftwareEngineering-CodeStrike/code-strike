import assert from 'node:assert/strict'
import test from 'node:test'

/**
 * Regression tests for the deployed Planner failure in issue #19.
 *
 * Drives the real student client against the running FastAPI backend and the
 * MySQL 8.4 database. The backend must be started with a SEMESTER_START_DATE
 * and a PERIOD_TIMES configuration, because the client now reads the timetable
 * from the server instead of assuming a number of periods.
 *
 * Expects CODE_STRIKE_API_BASE_URL (default http://127.0.0.1:8000/api/v1).
 * CODE_STRIKE_API_NO_CONFIG_BASE_URL points at a second instance started
 * without a timetable, which is where the missing-configuration feedback is
 * checked; that check is skipped when the variable is not set.
 */

const baseUrl = process.env.CODE_STRIKE_API_BASE_URL ?? 'http://127.0.0.1:8000/api/v1'
const noConfigBaseUrl = process.env.CODE_STRIKE_API_NO_CONFIG_BASE_URL ?? ''

const storage = new Map()
globalThis.uni = {
  getStorageSync: (key) => storage.get(key),
  setStorageSync: (key, value) => storage.set(key, value),
  removeStorageSync: (key) => storage.delete(key),
}

const { createStudentApiClient } = await import('../../src/api/client.ts')
const { createStudentHttpTransport } = await import('../../src/api/http-transport.ts')

const sentMethods = []

function uniqueId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`
}

function uniquePassword() {
  return `Hotfix-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}!`
}

function fetchAdapter() {
  return async (request) => {
    sentMethods.push(request.method)
    const response = await fetch(request.url, {
      method: request.method,
      headers: request.header,
      body: request.data === undefined ? undefined : JSON.stringify(request.data),
    })
    const text = await response.text()
    return { statusCode: response.status, data: text ? JSON.parse(text) : null }
  }
}

function makeClient(initialToken = null, base = baseUrl) {
  let token = initialToken
  const tokenStore = {
    get: () => token,
    set: (value) => { token = value },
    clear: () => { token = null },
  }
  const transport = createStudentHttpTransport({
    baseUrl: base,
    adapter: fetchAdapter(),
    tokenStore,
  })
  return { api: createStudentApiClient({ mode: 'api', transport }), tokenStore }
}

async function rawJson(path, { method = 'GET', token, body, base = baseUrl } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  const data = text ? JSON.parse(text) : null
  return { status: response.status, data }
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
  : `The CodeStrike API is not reachable at ${baseUrl}. Start the backend before running the planner hotfix E2E tests.`
const skipNoConfig = skip || !noConfigBaseUrl
  ? skip || 'Set CODE_STRIKE_API_NO_CONFIG_BASE_URL to a backend started without a timetable.'
  : false

const SELECTED_DATE = '2026-11-29'

let studentToken = null
let studentApi = null

test('the client reads the timetable from the server and the teaching week of the selected date', { skip }, async () => {
  const { api, tokenStore } = makeClient()
  const registered = await api.register({ username: uniqueId('hotfix_student'), password: uniquePassword() })
  tokenStore.set(registered.accessToken)
  studentToken = registered.accessToken
  studentApi = api

  const timetable = await api.getPlannerTimetable(SELECTED_DATE)
  assert.equal(timetable.semesterStartDate, '2026-09-07')
  assert.equal(timetable.startWeek, 12)
  assert.equal(timetable.weekday, 7)

  // The periods the client offers are exactly the periods the server has.
  const periods = await api.listSchoolPeriods()
  assert.equal(periods.length, timetable.periods.length)
  assert.deepEqual(periods.map((row) => row.period), timetable.periods.map((row) => row.period))
  assert.ok(periods.every((row) => row.startTime && row.endTime))
})

test('a course saved from the planner lands on the date the student is looking at', { skip }, async () => {
  const timetable = await studentApi.getPlannerTimetable(SELECTED_DATE)
  const created = await studentApi.createCourse({
    name: 'Design Research',
    actualStartWeek: '2026-11-23',
    startWeek: timetable.startWeek,
    weekday: timetable.weekday,
    startPeriod: 1,
    endPeriod: 2,
    room: 'B204',
    repeatCount: 1,
  })
  assert.equal(created.ok, true, created.message)
  assert.equal(created.data.createdCount, 1)
  assert.equal(created.data.occurrences[0].actualDate, SELECTED_DATE)
  assert.equal(created.data.occurrences[0].startTime, '08:00:00')
  assert.equal(created.data.occurrences[0].endTime, '09:40:00')

  const day = await studentApi.getPlannerView(SELECTED_DATE, 'Day')
  assert.equal(day.ok, true, day.message)
  assert.ok(day.data.occurrences.some((row) => row.title === 'Design Research'))

  // The course is not in the first week of the semester any more.
  const weekOne = await studentApi.getPlannerView('2026-09-08', 'Day')
  assert.equal(weekOne.ok, true)
  assert.equal(weekOne.data.occurrences.length, 0)
})

test('a repeating course generates one occurrence per week', { skip }, async () => {
  const timetable = await studentApi.getPlannerTimetable('2026-09-14')
  const created = await studentApi.createCourse({
    name: 'Algorithms',
    actualStartWeek: '2026-09-07',
    startWeek: timetable.startWeek,
    weekday: timetable.weekday,
    startPeriod: 3,
    endPeriod: 4,
    room: 'Lab 402',
    repeatCount: 3,
  })
  assert.equal(created.ok, true, created.message)
  assert.equal(created.data.createdCount, 3)
  const dates = created.data.occurrences.map((row) => row.actualDate).sort()
  assert.deepEqual(dates, ['2026-09-14', '2026-09-21', '2026-09-28'])
})

test('a period the server does not have is refused with the server code', { skip }, async () => {
  const timetable = await studentApi.getPlannerTimetable(SELECTED_DATE)
  const maxPeriod = Math.max(...timetable.periods.map((p) => p.period))
  const created = await studentApi.createCourse({
    name: 'Out of Range Period',
    actualStartWeek: '2026-11-23',
    startWeek: timetable.startWeek,
    weekday: timetable.weekday,
    startPeriod: maxPeriod + 1,
    endPeriod: maxPeriod + 2,
    room: 'Nowhere',
    repeatCount: 1,
  })
  assert.equal(created.ok, false)
  assert.equal(created.code, 'PLANNER_PERIOD_UNKNOWN')
  assert.match(created.message, /not configured/i)
})

test('evening periods 9-12 and repeating k/N occurrence metadata survive reload and single delete', { skip }, async () => {
  const timetable = await studentApi.getPlannerTimetable('2026-12-04')
  const maxPeriod = Math.max(...timetable.periods.map((p) => p.period))
  if (maxPeriod < 12) return
  const created = await studentApi.createCourse({
    name: 'Beta Evening Studio',
    actualStartWeek: '2026-11-30',
    startWeek: timetable.startWeek,
    weekday: timetable.weekday,
    startPeriod: 9,
    endPeriod: 12,
    room: 'Lab 402',
    repeatCount: 4,
  })
  assert.equal(created.ok, true, created.message)
  assert.equal(created.data.createdCount, 4)
  assert.equal(created.data.occurrences[0].startTime, '19:00:00')
  assert.equal(created.data.occurrences[0].endTime, '22:25:00')
  assert.deepEqual(
    created.data.occurrences.map((o) => [o.occurrenceNumber, o.occurrenceCount]),
    [[1, 4], [2, 4], [3, 4], [4, 4]],
  )

  const weekView = await studentApi.getPlannerView('2026-12-04', 'Week')
  assert.equal(weekView.ok, true)
  const firstInWeek = weekView.data.occurrences.find((o) => o.id === created.data.occurrences[0].id)
  assert.ok(firstInWeek)
  assert.equal(firstInWeek.occurrenceNumber, 1)
  assert.equal(firstInWeek.occurrenceCount, 4)

  const deleted = await studentApi.deletePlannerOccurrence(created.data.occurrences[1].id)
  assert.equal(deleted.ok, true)
  const thirdAfter = await studentApi.getPlannerOccurrence(created.data.occurrences[2].id)
  assert.equal(thirdAfter.ok, true)
  assert.equal(thirdAfter.data.occurrenceNumber, 2)
  assert.equal(thirdAfter.data.occurrenceCount, 3)
})

test('a timed plan and a to-do can be added, edited, completed, undone and deleted', { skip }, async () => {
  const plan = await studentApi.createPlannerItem({
    type: 'TimedPlan',
    title: 'Algorithm review',
    assignedDate: SELECTED_DATE,
    startTime: '19:00',
    endTime: '20:00',
    repeatCount: 1,
  })
  assert.equal(plan.ok, true, plan.message)

  const todo = await studentApi.createPlannerItem({
    type: 'Todo',
    title: 'Submit slides',
    description: 'Review metrics',
    assignedDate: SELECTED_DATE,
    repeatCount: 1,
  })
  assert.equal(todo.ok, true, todo.message)
  const todoId = todo.data[0].id

  const edited = await studentApi.updatePlannerOccurrence(todoId, {
    title: 'Submit the slides',
    actualDate: SELECTED_DATE,
    description: 'Review the metrics',
  })
  assert.equal(edited.ok, true, edited.message)
  assert.equal(edited.data.title, 'Submit the slides')

  const done = await studentApi.togglePlannerTodo(todoId, true)
  assert.equal(done.ok, true, done.message)
  assert.equal(done.data.completed, true)

  const undone = await studentApi.togglePlannerTodo(todoId, false)
  assert.equal(undone.ok, true, undone.message)
  assert.equal(undone.data.completed, false)

  const removed = await studentApi.deletePlannerOccurrence(todoId)
  assert.equal(removed.ok, true, removed.message)
  const gone = await studentApi.getPlannerOccurrence(todoId)
  assert.equal(gone.ok, false)
})

test('the data survives a reload and stays private to its owner', { skip }, async () => {
  const fresh = makeClient(studentToken).api
  const day = await fresh.getPlannerView(SELECTED_DATE, 'Day')
  assert.equal(day.ok, true, day.message)
  assert.ok(day.data.occurrences.length > 0)

  const week = await fresh.getPlannerView(SELECTED_DATE, 'Week')
  assert.equal(week.ok, true, week.message)
  assert.equal(week.data.rangeStart, '2026-11-23')
  assert.equal(week.data.rangeEnd, '2026-11-29')

  const other = makeClient()
  const registered = await other.api.register({ username: uniqueId('hotfix_other'), password: uniquePassword() })
  other.tokenStore.set(registered.accessToken)
  const otherDay = await other.api.getPlannerView(SELECTED_DATE, 'Day')
  assert.equal(otherDay.ok, true)
  assert.equal(otherDay.data.occurrences.length, 0)

  const stolen = await other.api.getPlannerOccurrence(day.data.occurrences[0].id)
  assert.equal(stolen.ok, false)
})

test('an expired or missing session is refused and does not leave the planner loading', { skip }, async () => {
  const anonymous = makeClient()
  const view = await anonymous.api.getPlannerView(SELECTED_DATE, 'Day')
  assert.equal(view.ok, false)
  assert.equal(view.code, 'UNAUTHENTICATED')

  const expired = makeClient('not-a-real-token')
  const restored = await expired.api.restoreSession()
  assert.equal(restored, null)

  const raw = await rawJson('/planner/day?date=' + SELECTED_DATE, { token: 'not-a-real-token' })
  assert.equal(raw.status, 401)
  assert.equal(raw.data.code, 'UNAUTHENTICATED')
})

test('the client never sends PATCH, so the mini program can run the same code', { skip }, async () => {
  const patchCalls = sentMethods.filter((method) => method === 'PATCH')
  assert.deepEqual(patchCalls, [])
  assert.ok(sentMethods.includes('POST'))
})

test('a backend without a timetable reports the configuration failure to the client', { skip: skipNoConfig }, async () => {
  const client = makeClient(studentToken, noConfigBaseUrl)
  const response = await rawJson('/planner/timetable?date=' + SELECTED_DATE, {
    token: studentToken,
    base: noConfigBaseUrl,
  })
  assert.equal(response.status, 503)
  assert.equal(response.data.code, 'PLANNER_CONFIG_MISSING')

  await assert.rejects(() => client.api.listSchoolPeriods(), (error) => {
    assert.equal(error.status, 503)
    assert.equal(error.code, 'PLANNER_CONFIG_MISSING')
    return true
  })
})
