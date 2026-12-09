import assert from 'node:assert/strict'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * B4 tests for the student token store.
 *
 * The store keeps a module-level in-memory copy next to the platform key/value
 * store, plus a tombstone that stops a persistent removal that failed from
 * reviving a signed-out session. Every case imports a private copy of the
 * module, because that state is module-level by design.
 */

const APP_DIR = dirname(dirname(fileURLToPath(import.meta.url)))
const TOKEN_STORE = pathToFileURL(join(APP_DIR, 'src/api/token-store.ts')).href
const ACCESS_TOKEN_KEY = 'codestrike:access-token'

let caseCounter = 0
async function freshStore() {
  caseCounter += 1
  return import(`${TOKEN_STORE}?case=${caseCounter}`)
}

function installUni(overrides = {}) {
  const storage = new Map()
  globalThis.uni = {
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: (key) => storage.delete(key),
    ...overrides,
  }
  return storage
}

test('without a platform store the token survives in memory for the session', async () => {
  delete globalThis.uni
  const module = await freshStore()
  const store = module.createUniTokenStore()

  assert.equal(store.get(), null)
  store.set('token-memory')
  assert.equal(store.get(), 'token-memory')
  store.clear()
  assert.equal(store.get(), null)
})

test('a persistent token is read back when this session has not written one', async () => {
  const storage = installUni()
  storage.set(ACCESS_TOKEN_KEY, 'token-persisted')
  const module = await freshStore()
  const store = module.createUniTokenStore()

  assert.equal(store.get(), 'token-persisted')
})

test('a non-string or empty persistent value is treated as no token', async () => {
  const storage = installUni()
  storage.set(ACCESS_TOKEN_KEY, { not: 'a token' })
  const module = await freshStore()
  const store = module.createUniTokenStore()

  assert.equal(store.get(), null)
  storage.set(ACCESS_TOKEN_KEY, '')
  assert.equal(store.get(), null)
})

test('the in-memory copy wins over the persistent one', async () => {
  const storage = installUni()
  const module = await freshStore()
  const store = module.createUniTokenStore()

  store.set('token-current')
  storage.set(ACCESS_TOKEN_KEY, 'token-stale')
  assert.equal(store.get(), 'token-current')
})

test('a removal that never reached persistent storage is never read back', async () => {
  const storage = installUni()
  const module = await freshStore()
  const store = module.createUniTokenStore()

  store.set('token-signed-in')
  assert.equal(storage.get(ACCESS_TOKEN_KEY), 'token-signed-in')

  // The platform refuses the removal, so the stale token is still stored.
  globalThis.uni.removeStorageSync = () => {
    throw new Error('storage unavailable')
  }
  store.clear()

  assert.equal(storage.get(ACCESS_TOKEN_KEY), 'token-signed-in')
  assert.equal(store.get(), null)

  // A later successful write makes persistent storage authoritative again.
  const module2 = await freshStore()
  delete globalThis.uni.removeStorageSync
  const store2 = module2.createUniTokenStore()
  store2.set('token-next')
  assert.equal(store2.get(), 'token-next')
  assert.equal(storage.get(ACCESS_TOKEN_KEY), 'token-next')
})

test('a failed persistent write keeps the token usable for this session', async () => {
  installUni({
    setStorageSync: () => {
      throw new Error('quota exceeded')
    },
  })
  const module = await freshStore()
  const store = module.createUniTokenStore()

  store.set('token-session-only')
  assert.equal(store.get(), 'token-session-only')
})

test('a read that throws is treated as no persistent token', async () => {
  installUni({
    getStorageSync: () => {
      throw new Error('storage unavailable')
    },
  })
  const module = await freshStore()
  const store = module.createUniTokenStore()

  assert.equal(store.get(), null)
})

test('every store instance shares the same session', async () => {
  installUni()
  const module = await freshStore()
  const first = module.createUniTokenStore()
  const second = module.createUniTokenStore()

  first.set('token-shared')
  assert.equal(second.get(), 'token-shared')
  second.clear()
  assert.equal(first.get(), null)
  assert.equal(module.appTokenStore.get(), null)
})
