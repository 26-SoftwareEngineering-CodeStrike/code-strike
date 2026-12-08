import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError } from '@codestrike/contracts/http'
import { createAdminApiClient } from '../src/api/client.ts'
import { buildSkillNameMap, resolveSkillChips, truncateSkillId } from '../src/views/skill-labels.ts'

function recordingClient(reply) {
  let token = 'saved'
  const calls = []
  const tokenStore = {
    get: () => token,
    set: (value) => { token = value },
    clear: () => { token = null },
  }
  const transport = {
    async request(request) {
      calls.push({ ...request })
      return reply(request)
    },
  }
  const api = createAdminApiClient({ mode: 'api', transport, tokenStore })
  return { api, calls, tokenStore }
}

test('the catalog is read without an authenticated request, and writes require the session', async () => {
  const { api, calls } = recordingClient(() => ({ id: 's1', name: 'Python' }))
  await api.listSkills()
  await api.createSkill({ name: 'Rust' })
  await api.updateSkill('a/b', { name: 'Go' })

  assert.deepEqual(calls.map(c => [c.method ?? 'GET', c.path]), [
    ['GET', '/skills'],
    ['POST', '/skills'],
    ['PATCH', '/skills/a%2Fb'],
  ])
  assert.equal(calls[0].auth, undefined)
  assert.equal(calls[1].auth, 'required')
  assert.equal(calls[2].auth, 'required')
  assert.deepEqual(calls[1].body, { name: 'Rust' })
  assert.deepEqual(calls[2].body, { name: 'Go' })
})

test('a rejected write ends the session on 401 or 403 but not on a conflict', async () => {
  for (const [status, expectedToken] of [[401, null], [403, null], [409, 'saved']]) {
    const { api, tokenStore } = recordingClient(() => {
      throw new ApiError('nope', { kind: 'http', status, code: status === 409 ? 'SKILL_EXISTS' : 'FORBIDDEN' })
    })
    await assert.rejects(api.createSkill({ name: 'Rust' }))
    assert.equal(tokenStore.get(), expectedToken)
  }
})

test('the mock catalog lists by name, creates, and renames without changing the id', async () => {
  const api = createAdminApiClient({ mode: 'mock' })
  const initial = await api.listSkills()
  assert.ok(initial.length > 0)
  assert.deepEqual(initial.map(s => s.name), [...initial.map(s => s.name)].sort((a, b) => a.localeCompare(b)))

  const created = await api.createSkill({ name: '  Quantum  ' })
  assert.equal(created.name, 'Quantum')
  assert.ok(created.id)

  const renamed = await api.updateSkill(created.id, { name: 'Quantum Computing' })
  assert.equal(renamed.id, created.id)
  assert.equal(renamed.name, 'Quantum Computing')

  const after = await api.listSkills()
  assert.equal(after.filter(s => s.id === created.id).length, 1)
  assert.equal(after.find(s => s.id === created.id)?.name, 'Quantum Computing')
})

test('the mock rejects a duplicate name case-insensitively and keeps the original', async () => {
  const api = createAdminApiClient({ mode: 'mock' })
  const before = await api.listSkills()
  const target = before.find(s => s.name === 'Python')
  assert.ok(target)

  await assert.rejects(
    api.createSkill({ name: 'python' }),
    error => error instanceof ApiError && error.status === 409 && error.code === 'SKILL_EXISTS',
  )
  // Renaming a skill to its own name is not a conflict.
  assert.equal((await api.updateSkill(target.id, { name: 'PYTHON' })).id, target.id)
})

test('the mock applies the backend name bounds before trimming', async () => {
  const api = createAdminApiClient({ mode: 'mock' })
  for (const name of ['', '   ', 'x'.repeat(101)]) {
    await assert.rejects(
      api.createSkill({ name }),
      error => error instanceof ApiError && error.status === 422 && error.code === 'VALIDATION_ERROR',
    )
  }
  const missing = await api.listSkills()
  await assert.rejects(
    api.updateSkill('does-not-exist', { name: 'Anything' }),
    error => error instanceof ApiError && error.status === 404 && error.code === 'NOT_FOUND',
  )
  assert.deepEqual(await api.listSkills(), missing)
})

test('skill ids resolve to readable labels and fall back to a truncated id', () => {
  const names = buildSkillNameMap([{ id: 'id-python', name: 'Python' }, { id: 'id-vue', name: 'Vue' }])

  const known = resolveSkillChips({ skillIds: ['id-python', 'id-vue'] }, names)
  assert.deepEqual(known.map(c => [c.label, c.known]), [['Python', true], ['Vue', true]])

  const unknown = resolveSkillChips({ skillIds: ['0123456789abcdef'] }, names)
  assert.deepEqual(unknown, [{ label: '01234567…', known: false, fullId: '0123456789abcdef' }])
  assert.equal(truncateSkillId('short'), 'short')

  assert.deepEqual(resolveSkillChips({}, names), [])
  assert.deepEqual(resolveSkillChips({ skillIds: [] }, names), [])
})

test('the live catalog name wins over an embedded payload name after a rename', () => {
  const renamed = buildSkillNameMap([{ id: 'id-python', name: 'Python 3' }])
  const embedded = resolveSkillChips({ skills: [{ id: 'id-python', name: 'Python' }] }, renamed)
  assert.deepEqual(embedded, [{ label: 'Python 3', known: true }])

  // An embedded object the catalog does not know keeps its own readable name.
  const detached = resolveSkillChips({ skills: [{ id: 'gone', name: 'Legacy' }] }, renamed)
  assert.deepEqual(detached, [{ label: 'Legacy', known: true }])

  // An embedded id with no name anywhere degrades to the truncated fallback.
  const bare = resolveSkillChips({ skills: [{ id: 'abcdef123456' }] }, renamed)
  assert.deepEqual(bare, [{ label: 'abcdef12…', known: false, fullId: 'abcdef123456' }])
})

test('two mock clients keep independent catalogs, so test order cannot matter', async () => {
  const first = createAdminApiClient({ mode: 'mock' })
  const second = createAdminApiClient({ mode: 'mock' })

  const seed = await second.listSkills()
  const created = await first.createSkill({ name: 'Isolated' })
  assert.deepEqual(
    await second.listSkills(),
    seed,
    'a write through one client must not be visible through another',
  )

  // Both catalogs number their own creations from the same starting point, so a
  // suite that runs these in any order still sees the same ids.
  const mirrored = await second.createSkill({ name: 'Isolated' })
  assert.equal(mirrored.id, created.id)
  assert.equal(created.id, 'mock-skill-new-1')
})

test('an empty catalog still renders every id as an identifiable fallback', () => {
  const chips = resolveSkillChips({ skillIds: ['aaaaaaaa1111', 'bbbbbbbb2222'] }, {})
  assert.deepEqual(chips.map(c => c.known), [false, false])
  assert.deepEqual(chips.map(c => c.fullId), ['aaaaaaaa1111', 'bbbbbbbb2222'])
})
