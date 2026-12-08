import assert from 'node:assert/strict'
import test from 'node:test'
import { createModerationApi } from '../src/api/moderation.ts'

// The server pages posts, comments and submissions together, so a Competition
// queue page is mostly rows the client has to skip. These helpers build a server
// that answers offset/limit exactly the way the real endpoint does.
function pagedServer(rows) {
  const calls = []
  const request = async ({ query }) => {
    calls.push({ offset: query.offset, limit: query.limit })
    return rows.slice(query.offset, query.offset + query.limit)
  }
  return { api: createModerationApi(request), calls }
}

function content(i, kind = 'Post') {
  return {
    id: `r${i}`,
    revisionId: `r${i}`,
    targetId: `t${i}`,
    kind,
    status: 'Pending',
    proposed: { text: `row ${i}` },
  }
}

function rowsOf(total, pick) {
  return Array.from({ length: total }, (_, i) => content(i, pick(i, total)))
}

test('a repeated request for the same cursor returns an identical page', async () => {
  const rows = rowsOf(250, i => (i % 3 === 0 ? 'Competition' : 'Post'))
  const { api } = pagedServer(rows)

  const first = await api.listRevisions('Competition', 'Pending', 40, 5)
  const again = await api.listRevisions('Competition', 'Pending', 40, 5)

  assert.deepEqual(again, first)
  assert.equal(first.items.length, 5)
  assert.ok(first.nextOffset > 40, 'the cursor must move past the offset it was asked for')
})

test('a full page of skipped rows is walked past rather than treated as the end', async () => {
  // The only Competition row sits on the third server page, so the client has to
  // walk past two full pages of rows it must discard.
  const rows = rowsOf(250, i => (i === 240 ? 'Competition' : 'Post'))
  const { api, calls } = pagedServer(rows)

  const page = await api.listRevisions('Competition', 'Pending', 0, 5)
  assert.deepEqual(page.items.map(r => r.revisionId), ['r240'])
  assert.equal(page.nextOffset, null)
  assert.deepEqual(calls.map(c => c.offset), [0, 100, 200])
  assert.ok(calls.every(c => c.limit === 100), 'the Competition queue pages at the server maximum')
})

test('every cursor the client returns advances, or the traversal is finished', async () => {
  const shapes = [
    ['dense', i => 'Competition'],
    ['alternating', i => (i % 2 ? 'Competition' : 'Post')],
    ['sparse', i => (i % 150 === 0 ? 'Competition' : 'Post')],
    ['tail only', (i, total) => (i === total - 1 ? 'Competition' : 'Post')],
    ['never', () => 'Post'],
  ]

  for (const [name, pick] of shapes) {
    for (const total of [0, 1, 99, 100, 101, 250]) {
      for (const limit of [1, 5, 20, 100]) {
        const rows = rowsOf(total, pick)
        const { api } = pagedServer(rows)
        let offset = 0
        let hops = 0

        while (offset !== null) {
          const label = `${name} total=${total} limit=${limit} offset=${offset}`
          const page = await api.listRevisions('Competition', 'Pending', offset, limit)
          assert.ok(page.items.length <= limit, `${label} returned more rows than requested`)

          if (page.nextOffset === null) break
          assert.ok(page.nextOffset > offset, `${label} returned a cursor that does not advance`)

          offset = page.nextOffset
          assert.ok(++hops <= 1000, `${label} did not terminate`)
        }
      }
    }
  }
})

test('following the cursors visits every matching row exactly once', async () => {
  for (const total of [0, 1, 100, 101, 250, 301]) {
    for (const limit of [1, 5, 20, 100]) {
      const rows = rowsOf(total, i => (i % 7 === 0 ? 'Competition' : 'Post'))
      const expected = rows.filter(r => r.kind === 'Competition').map(r => r.revisionId)
      const { api } = pagedServer(rows)

      const seen = []
      let offset = 0
      while (offset !== null) {
        const page = await api.listRevisions('Competition', 'Pending', offset, limit)
        seen.push(...page.items.map(r => r.revisionId))
        offset = page.nextOffset
      }

      assert.deepEqual(seen, expected, `total=${total} limit=${limit}`)
    }
  }
})

test('a row count that is an exact multiple of the batch size still terminates', async () => {
  // The client stops on a short page, so a total that divides evenly by the batch
  // size is the boundary where an off-by-one would walk one page too far.
  const rows = rowsOf(300, () => 'Post')
  const { api, calls } = pagedServer(rows)

  const page = await api.listRevisions('Competition', 'Pending', 0, 5)
  assert.deepEqual(page.items, [])
  assert.equal(page.nextOffset, null)
  assert.deepEqual(calls.map(c => c.offset), [0, 100, 200, 300])
})
