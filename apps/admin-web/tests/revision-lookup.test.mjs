import assert from 'node:assert/strict'
import test from 'node:test'
import { findRevision } from './revision-lookup.mjs'

/** Serves a fixed queue through the same { items, nextOffset } contract as listRevisions. */
function pagedApi(rows, pageSize) {
  const requested = []
  const api = {
    async listRevisions(_queue, _status, offset, limit) {
      requested.push(offset)
      const size = limit ?? pageSize
      const items = rows.slice(offset, offset + size)
      const nextOffset = offset + size < rows.length ? offset + size : null
      return { items, nextOffset }
    },
  }
  return { api, requested }
}

function row(revisionId) {
  return { revisionId, kind: 'Recruitment', targetId: 'team', status: 'Approved', proposed: {} }
}

test('a revision on the first page is returned without paging', async () => {
  const rows = [row('a'), row('b'), row('c')]
  const { api, requested } = pagedApi(rows, 2)
  const found = await findRevision(api, 'Recruitment', 'Approved', 'b', { pageSize: 2 })
  assert.equal(found?.revisionId, 'b')
  assert.deepEqual(requested, [0])
})

test('a revision beyond the first page is found by following nextOffset', async () => {
  const rows = Array.from({ length: 122 }, (_, index) => row(`rev-${index}`))
  const { api, requested } = pagedApi(rows, 50)
  const found = await findRevision(api, 'Recruitment', 'Approved', 'rev-120', { pageSize: 50 })
  assert.equal(found?.revisionId, 'rev-120')
  assert.deepEqual(requested, [0, 50, 100])
})

test('an absent revision ends on the exhausted cursor instead of looping', async () => {
  const rows = Array.from({ length: 120 }, (_, index) => row(`rev-${index}`))
  const { api, requested } = pagedApi(rows, 50)
  assert.equal(await findRevision(api, 'Recruitment', 'Approved', 'missing', { pageSize: 50 }), undefined)
  assert.deepEqual(requested, [0, 50, 100])
})

test('a cursor that repeats or fails to advance cannot spin forever', async () => {
  const calls = []
  const api = {
    async listRevisions(_queue, _status, offset) {
      calls.push(offset)
      // A defective server keeps handing back the same cursor.
      return { items: [row('other')], nextOffset: offset }
    },
  }
  assert.equal(await findRevision(api, 'Content', 'Pending', 'target', { pageSize: 10 }), undefined)
  assert.deepEqual(calls, [0])
})

test('the page budget bounds the number of requests', async () => {
  const rows = Array.from({ length: 500 }, (_, index) => row(`rev-${index}`))
  const { api, requested } = pagedApi(rows, 10)
  assert.equal(
    await findRevision(api, 'Content', 'Pending', 'rev-499', { pageSize: 10, maxPages: 3 }),
    undefined,
  )
  assert.equal(requested.length, 3)
})
