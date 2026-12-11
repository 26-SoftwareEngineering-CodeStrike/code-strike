import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError } from '@codestrike/contracts/http'
import { createStudentApiClient } from '../src/api/client.ts'

/**
 * Regression tests for the deployed Planner failure in issue #19. The client
 * used to assume twelve school periods and a teaching week of 1, and it sent
 * PATCH, which the WeChat mini program network API does not document.
 */

function recordingClient(routes) {
  const calls = []
  const transport = {
    async request(request) {
      const key = `${request.method ?? 'GET'} ${request.path}`
      calls.push({ ...request, key })
      const handler = routes[key]
      if (!handler) throw new Error(`Unexpected request: ${key}`)
      return typeof handler === 'function' ? handler(request) : handler
    },
  }
  return { api: createStudentApiClient({ mode: 'api', transport }), calls }
}

const productionTimetable = {
  semesterStartDate: '2026-09-07',
  weekOneMonday: '2026-09-07',
  periods: [
    { period: 1, startTime: '08:00:00', endTime: '08:45:00' },
    { period: 2, startTime: '08:55:00', endTime: '09:40:00' },
    { period: 3, startTime: '10:00:00', endTime: '10:45:00' },
    { period: 4, startTime: '10:55:00', endTime: '11:40:00' },
    { period: 5, startTime: '14:00:00', endTime: '14:45:00' },
    { period: 6, startTime: '14:55:00', endTime: '15:40:00' },
    { period: 7, startTime: '16:00:00', endTime: '16:45:00' },
    { period: 8, startTime: '16:55:00', endTime: '17:40:00' },
  ],
  date: '2026-11-29',
  startWeek: 12,
  weekday: 7,
}

test('the school periods come from the server timetable and not from a hardcoded list', async () => {
  const { api, calls } = recordingClient({
    'GET /planner/timetable': ({ auth, query }) => {
      assert.equal(auth, 'required')
      // The period list itself does not need a date; the teaching week does.
      return query?.date ? { ...productionTimetable, date: query.date } : productionTimetable
    },
  })

  const periods = await api.listSchoolPeriods()
  assert.equal(periods.length, 8)
  assert.equal(periods[0].startTime, '08:00:00')
  assert.equal(periods[7].endTime, '17:40:00')
  assert.ok(!periods.some((period) => period.period > 8))
  assert.equal(calls[0].query, undefined)

  const timetable = await api.getPlannerTimetable('2026-11-29')
  assert.equal(timetable.startWeek, 12)
  assert.equal(timetable.weekday, 7)
  assert.equal(timetable.semesterStartDate, '2026-09-07')
  assert.equal(calls.length, 2)
})

test('the timetable request asks for the teaching week of the selected date', async () => {
  const { api, calls } = recordingClient({
    'GET /planner/timetable': ({ query }) => ({ ...productionTimetable, date: query.date }),
  })
  const timetable = await api.getPlannerTimetable('2026-09-07')
  assert.equal(timetable.date, '2026-09-07')
  assert.equal(calls[0].query.date, '2026-09-07')
})

test('the client never sends PATCH, which the mini program network API does not document', async () => {
  const seen = []
  const transport = {
    async request(request) {
      seen.push(`${request.method ?? 'GET'} ${request.path}`)
      const key = `${request.method ?? 'GET'} ${request.path}`
      if (key === 'GET /planner/items/item-1') {
        return {
          id: 'item-1', recurrenceId: null, kind: 'Todo', title: 'Task', date: '2026-11-29',
          startTime: null, endTime: null, startWeek: null, weekday: null, startPeriod: null,
          endPeriod: null, room: null, description: null, deadline: null, completed: false,
          createdAt: '2026-11-29T10:00:00', updatedAt: '2026-11-29T10:00:00',
        }
      }
      if (key === 'GET /planner/timetable') return productionTimetable
      if (key === 'POST /planner/items/item-1/update') {
        return {
          id: 'item-1', recurrenceId: null, kind: 'Todo', title: 'Task', date: '2026-11-29',
          startTime: null, endTime: null, startWeek: null, weekday: null, startPeriod: null,
          endPeriod: null, room: null, description: null, deadline: null, completed: true,
          createdAt: '2026-11-29T10:00:00', updatedAt: '2026-11-29T10:05:00',
        }
      }
      if (key === 'POST /profiles/me/update') return { name: 'Ada' }
      if (key === 'GET /notifications') return { items: [], unreadCount: 0 }
      if (key === 'POST /notifications/n-1/update') return { id: 'n-1', isRead: true }
      throw new Error(`Unexpected request: ${key}`)
    },
  }
  const api = createStudentApiClient({ mode: 'api', transport })

  await api.updatePlannerOccurrence('item-1', {
    title: 'Task', actualDate: '2026-11-29', description: 'Note',
  })
  await api.togglePlannerTodo('item-1', true)
  await api.saveProfile({ name: 'Ada' })
  await api.notifications.setRead('n-1', true)

  const patchCalls = seen.filter((entry) => entry.startsWith('PATCH'))
  assert.deepEqual(patchCalls, [])
  assert.ok(seen.includes('POST /planner/items/item-1/update'))
  assert.ok(seen.includes('POST /profiles/me/update'))
  assert.ok(seen.includes('POST /notifications/n-1/update'))
})

test('a missing timetable configuration is reported as a failed command, not as a crash', async () => {
  const { api } = recordingClient({
    'GET /planner/timetable': () => {
      throw new ApiError('Configure a valid SEMESTER_START_DATE and PERIOD_TIMES timetable.', {
        kind: 'http',
        status: 503,
        code: 'PLANNER_CONFIG_MISSING',
      })
    },
  })

  await assert.rejects(() => api.listSchoolPeriods(), (error) => {
    assert.equal(error.status, 503)
    assert.equal(error.code, 'PLANNER_CONFIG_MISSING')
    return true
  })
})

test('a course is created with the week and the weekday the server reports', async () => {
  const bodies = []
  const { api } = recordingClient({
    'GET /planner/timetable': () => productionTimetable,
    'POST /planner/items': ({ body }) => {
      bodies.push(body)
      return {
        items: [{
          id: 'course-1', recurrenceId: null, kind: 'Course', title: body.title,
          date: '2026-11-29', startTime: '08:00:00', endTime: '09:40:00',
          startWeek: body.startWeek, weekday: body.weekday, startPeriod: 1, endPeriod: 2,
          room: null, description: null, deadline: null, completed: false,
          createdAt: '2026-11-29T10:00:00', updatedAt: '2026-11-29T10:00:00',
        }],
        skipped: [],
      }
    },
  })

  const timetable = await api.getPlannerTimetable('2026-11-29')
  const created = await api.createCourse({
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
  assert.equal(created.data.occurrences[0].actualDate, '2026-11-29')
  assert.equal(bodies[0].startWeek, 12)
  assert.equal(bodies[0].weekday, 7)
})

test('the mock transport keeps its own period table and the mock mode is unchanged', async () => {
  const mockApi = createStudentApiClient({ mode: 'mock' })
  const periods = await mockApi.listSchoolPeriods()
  assert.equal(periods.length, 8)
  assert.equal(periods[0].startTime, '08:00')
  assert.equal(mockApi.personaSwitchingAvailable, true)
})

test('planner patch validation rejects inverted periods and non-positive startWeek', async () => {
  const {
    buildPlannerPatchPayload,
    resolveCoursePreviewDate,
    setPendingPlannerFocusDate,
    consumePendingPlannerFocusDate,
  } = await import('../src/api/planner.ts')

  assert.throws(
    () =>
      buildPlannerPatchPayload('Course', {
        title: 'Evening Seminar',
        actualDate: '2026-12-04',
        startWeek: 13,
        weekday: 5,
        startPeriod: 11,
        endPeriod: 9,
      }),
    /End period must not precede start period/,
  )

  assert.throws(
    () =>
      buildPlannerPatchPayload('Course', {
        title: 'Evening Seminar',
        actualDate: '2026-12-04',
        startWeek: 0,
        weekday: 5,
        startPeriod: 9,
        endPeriod: 10,
      }),
    /Start week must be a whole number/,
  )

  const validPatch = buildPlannerPatchPayload('Course', {
    title: 'Evening Seminar',
    actualDate: '2026-12-04',
    startWeek: 13,
    weekday: 5,
    startPeriod: 9,
    endPeriod: 12,
    room: 'Lab 402',
  })
  assert.deepEqual(validPatch, {
    title: 'Evening Seminar',
    room: 'Lab 402',
    startWeek: 13,
    weekday: 5,
    startPeriod: 9,
    endPeriod: 12,
  })

  assert.equal(resolveCoursePreviewDate('2026-09-07', 13, 5), '2026-12-04')
  assert.equal(resolveCoursePreviewDate('2026-09-07', 1, 1), '2026-09-07')

  setPendingPlannerFocusDate('2026-12-04')
  assert.equal(consumePendingPlannerFocusDate(), '2026-12-04')
  assert.equal(consumePendingPlannerFocusDate(), '')
})

test('planner view preserves server-computed occurrenceNumber and occurrenceCount (k/N)', async () => {
  const { api } = recordingClient({
    'GET /planner/week': () => ({
      items: [
        {
          id: 'occ-2',
          recurrenceId: 'rec-1',
          kind: 'Course',
          title: 'Evening Lab',
          date: '2026-12-11',
          startTime: '19:00:00',
          endTime: '20:40:00',
          startWeek: 14,
          weekday: 5,
          startPeriod: 9,
          endPeriod: 10,
          room: 'Lab 402',
          description: null,
          deadline: null,
          completed: false,
          occurrenceNumber: 2,
          occurrenceCount: 4,
          createdAt: '2026-12-04T10:00:00',
          updatedAt: '2026-12-04T10:00:00',
        },
      ],
      total: 1,
      page: 1,
      pageSize: 100,
      startDate: '2026-12-07',
      endDate: '2026-12-13',
    }),
  })

  const view = await api.getPlannerView('2026-12-11', 'Week')
  assert.equal(view.ok, true)
  assert.equal(view.data.occurrences[0].occurrenceNumber, 2)
  assert.equal(view.data.occurrences[0].occurrenceCount, 4)
})
