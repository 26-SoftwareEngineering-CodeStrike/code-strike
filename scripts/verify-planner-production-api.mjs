#!/usr/bin/env node
/**
 * Runs the Planner request matrix against a deployment and prints the real
 * HTTP status and the error envelope of every request.
 *
 * It is the same matrix that reproduced the Planner failure in issue #19:
 * the day and the week views, the creation of the three item kinds, the read
 * of one item, the partial update, the deletion, and the periods that the
 * server is not configured with.
 *
 *   node scripts/verify-planner-production-api.mjs --base http://host/api/v1 \
 *     --token <bearer> [--date 2026-11-29]
 *
 * The token is read from the environment or from --token; it is never printed.
 * The script only writes planner rows for the account that owns the token.
 */
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    base: { type: 'string' },
    token: { type: 'string' },
    date: { type: 'string' },
    'start-period': { type: 'string' },
    'end-period': { type: 'string' },
  },
})

const base = (values.base ?? process.env.CODE_STRIKE_API_BASE_URL ?? 'http://127.0.0.1:8000/api/v1').replace(/\/$/, '')
const token = values.token ?? process.env.CODE_STRIKE_PRODUCTION_TOKEN ?? ''
const date = values.date ?? '2026-11-29'
const startPeriod = Number(values['start-period'] ?? 1)
const endPeriod = Number(values['end-period'] ?? 2)

if (!token) {
  console.error('A bearer token is required: pass --token or set CODE_STRIKE_PRODUCTION_TOKEN.')
  process.exit(2)
}

async function call(label, method, path, body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  console.log('')
  console.log(`===== ${label}`)
  console.log(`--> ${method} ${path}`)
  if (body !== undefined) console.log(`body: ${JSON.stringify(body)}`)
  console.log(`HTTP ${response.status}`)
  console.log(text || '(empty body)')
  let parsed = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = null
  }
  return { status: response.status, data: parsed }
}

const created = []

await call('1. GET planner/day', 'GET', `/planner/day?date=${date}`)
await call('2. GET planner/week', 'GET', `/planner/week?date=${date}`)
await call('3. GET planner/timetable', 'GET', `/planner/timetable?date=${date}`)

const course = await call(
  '4. POST planner/items (a configured period range)',
  'POST',
  '/planner/items',
  {
    kind: 'Course', title: 'Verify Production Course', startWeek: 1, weekday: 1,
    startPeriod, endPeriod, room: 'B204', occurrenceCount: 1,
  },
)
for (const item of course.data?.items ?? []) created.push(item.id)

await call(
  '5. POST planner/items (a period the server does not have)',
  'POST',
  '/planner/items',
  {
    kind: 'Course', title: 'Verify Production Period Nine', startWeek: 1, weekday: 1,
    startPeriod: 9, endPeriod: 12, room: 'B204', occurrenceCount: 1,
  },
)

const plan = await call('6. POST planner/items (TimedPlan)', 'POST', '/planner/items', {
  kind: 'TimedPlan', title: 'Verify Production Plan', date,
  startTime: '19:00', endTime: '20:00', occurrenceCount: 1,
})
for (const item of plan.data?.items ?? []) created.push(item.id)

const todo = await call('7. POST planner/items (Todo)', 'POST', '/planner/items', {
  kind: 'Todo', title: 'Verify Production Todo', date, description: 'Verification', occurrenceCount: 1,
})
for (const item of todo.data?.items ?? []) created.push(item.id)

if (created.length > 0) {
  const target = created[created.length - 1]
  await call('8. GET planner/items/{id}', 'GET', `/planner/items/${target}`)
  await call('9. POST planner/items/{id}/update', 'POST', `/planner/items/${target}/update`, {
    completed: true,
  })
  await call('10. DELETE planner/items/{id}', 'DELETE', `/planner/items/${target}`)
}

console.log('')
console.log(`done — the account behind the token now holds ${created.length - 1} verification row(s)`)
