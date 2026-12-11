import assert from 'node:assert/strict'
import test from 'node:test'

const cacheModule = new URL('../src/api/image-cache.ts', import.meta.url)
const communityModule = new URL('../src/api/community.ts', import.meta.url)
const sessionModule = new URL('../src/api/session.ts', import.meta.url)
const clientModule = new URL('../src/api/client.ts', import.meta.url)

function png(size = 64) {
  const bytes = new Uint8Array(size)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10])
  return bytes.buffer
}

/** A transport that answers image reads and records every request it received. */
function imageTransport(responder) {
  const calls = []
  return {
    calls,
    async request(request) {
      calls.push(request)
      return responder(request)
    },
    async requestWithResponse(request) {
      calls.push(request)
      return responder(request)
    },
  }
}

async function freshApi(responder) {
  const { createCommunityApi } = await import(communityModule)
  const { imageCache } = await import(cacheModule)
  imageCache.clear()
  const transport = imageTransport(responder)
  return { api: createCommunityApi(transport), transport, imageCache }
}

// ------------------------------------------------------------------- cache accounting

test('the cache evicts the oldest entry when the entry count is exceeded', async () => {
  const { createImageCache, MAX_IMAGE_CACHE_ENTRIES } = await import(cacheModule)
  assert.equal(MAX_IMAGE_CACHE_ENTRIES, 20)

  const cache = createImageCache({ maxEntries: 2, maxBytes: 1000 })
  assert.equal(cache.set('a', { url: 'a', etag: null, bytes: 10 }), true)
  assert.equal(cache.set('b', { url: 'b', etag: null, bytes: 10 }), true)
  assert.equal(cache.set('c', { url: 'c', etag: null, bytes: 10 }), true)

  assert.equal(cache.size, 2)
  assert.equal(cache.get('a'), undefined)
  assert.deepEqual([cache.get('b').url, cache.get('c').url], ['b', 'c'])
})

test('the cache evicts by accounted bytes and never exceeds the budget', async () => {
  const { createImageCache, MAX_IMAGE_CACHE_BYTES } = await import(cacheModule)
  assert.equal(MAX_IMAGE_CACHE_BYTES, 20 * 1024 * 1024)

  const cache = createImageCache({ maxEntries: 10, maxBytes: 100 })
  cache.set('a', { url: 'a', etag: null, bytes: 60 })
  cache.set('b', { url: 'b', etag: null, bytes: 60 })

  assert.equal(cache.size, 1)
  assert.equal(cache.bytes, 60)
  assert.equal(cache.get('a'), undefined)
  assert.equal(cache.get('b').url, 'b')
})

test('an entry larger than the whole budget is refused and evicts nothing', async () => {
  const { createImageCache } = await import(cacheModule)
  const cache = createImageCache({ maxEntries: 10, maxBytes: 100 })
  cache.set('keep', { url: 'keep', etag: null, bytes: 40 })

  assert.equal(cache.set('huge', { url: 'huge', etag: null, bytes: 101 }), false)
  assert.equal(cache.size, 1)
  assert.equal(cache.bytes, 40)
  assert.equal(cache.get('keep').url, 'keep')
})

test('replacing an entry releases the bytes it used to account for', async () => {
  const { createImageCache } = await import(cacheModule)
  const cache = createImageCache({ maxEntries: 10, maxBytes: 100 })
  cache.set('a', { url: 'a', etag: null, bytes: 80 })
  cache.set('a', { url: 'a2', etag: null, bytes: 30 })

  assert.equal(cache.size, 1)
  assert.equal(cache.bytes, 30)
})

// ----------------------------------------------------------------- revalidation rules

test('a stored image is reused only after the server answers 304', async () => {
  const { api, transport, imageCache } = await freshApi((request) => {
    const conditional = request.headers['If-None-Match']
    if (conditional === '"img-1"') return { status: 304, data: new ArrayBuffer(0), headers: {} }
    return { status: 200, data: png(), headers: { ETag: '"img-1"', 'Cache-Control': 'private, no-cache' } }
  })

  const first = await api.image('1')
  assert.match(first, /^data:image\/png;base64,/)
  assert.equal(transport.calls.length, 1)
  assert.equal(transport.calls[0].headers['If-None-Match'], undefined)
  assert.equal(imageCache.size, 1)

  const second = await api.image('1')
  assert.equal(second, first)
  assert.equal(transport.calls.length, 2)
  assert.equal(transport.calls[1].headers['If-None-Match'], '"img-1"')
})

test('a no-store answer is never cached', async () => {
  const { api, transport, imageCache } = await freshApi(() => ({
    status: 200, data: png(), headers: { 'Cache-Control': 'private, no-store' },
  }))

  await api.image('1')
  await api.image('1')

  assert.equal(imageCache.size, 0)
  assert.equal(transport.calls.length, 2)
  assert.equal(transport.calls[1].headers['If-None-Match'], undefined)
})

test('a denied or failed read evicts the entry and propagates the error', async () => {
  const { imageCache } = await import(cacheModule)
  const { createCommunityApi } = await import(communityModule)
  let attempt = 0
  const transport = imageTransport(() => {
    attempt += 1
    if (attempt === 1) return { status: 200, data: png(), headers: { ETag: '"img-1"' } }
    throw new Error('denied')
  })
  imageCache.clear()
  const api = createCommunityApi(transport)

  await api.image('1')
  assert.equal(imageCache.size, 1)
  await assert.rejects(api.image('1'), /denied/)
  assert.equal(imageCache.size, 0)
})

test('a transport without response metadata cannot cache or revalidate', async () => {
  const { createCommunityApi } = await import(communityModule)
  const { imageCache } = await import(cacheModule)
  imageCache.clear()
  const calls = []
  const api = createCommunityApi({
    async request(request) {
      calls.push(request)
      return png()
    },
  })

  const first = await api.image('1')
  const second = await api.image('1')

  assert.equal(first, second)
  assert.equal(calls.length, 2)
  assert.equal(imageCache.size, 0)
})

test('a 304 without a cached entry falls back to a full read', async () => {
  // The very first read has no cached entry and sends no validator, yet the server
  // answers 304. The client must not return the empty body: it has to re-read.
  let first = true
  const { api, transport } = await freshApi(() => {
    if (first) {
      first = false
      return { status: 304, data: new ArrayBuffer(0), headers: {} }
    }
    return { status: 200, data: png(), headers: { ETag: '"img-1"' } }
  })

  const url = await api.image('1')
  assert.match(url, /^data:image\/png;base64,/)
  assert.equal(transport.calls.length, 2, 'the 304 without a cached body forces a full read')
  assert.equal(transport.calls[1].headers['If-None-Match'], undefined)
})

test('a 304 that resolves after a logout does not hand back the previous session image', async () => {
  const { imageCache } = await import(cacheModule)
  const { createCommunityApi } = await import(communityModule)
  const { clearSession } = await import(sessionModule)
  imageCache.clear()

  let release
  const gate = new Promise(resolve => { release = resolve })
  let revalidating = false
  const transport = imageTransport(async (request) => {
    if (request.headers['If-None-Match'] === '"img-1"') {
      revalidating = true
      await gate
      return { status: 304, data: new ArrayBuffer(0), headers: {} }
    }
    // The seeding read and the post-logout re-read return different bytes, so the two
    // data URLs cannot be confused.
    return { status: 200, data: png(revalidating ? 96 : 64), headers: { ETag: '"img-1"' } }
  })
  const api = createCommunityApi(transport)

  const beforeLogout = await api.image('1')
  assert.equal(imageCache.size, 1)

  const pending = api.image('1')
  clearSession()
  release()
  const afterLogout = await pending

  assert.notEqual(afterLogout, beforeLogout, "the previous session's image must not survive a logout")
  assert.equal(transport.calls.length, 3, 'the stale 304 must be replaced by a full read')
  assert.equal(transport.calls[2].headers['If-None-Match'], undefined)
})

// ------------------------------------------------------------------ session isolation

test('logging out clears the cache and an in-flight read cannot refill it', async () => {
  const { imageCache } = await import(cacheModule)
  const { createCommunityApi } = await import(communityModule)
  const { clearSession } = await import(sessionModule)
  imageCache.clear()

  let release
  const gate = new Promise(resolve => { release = resolve })
  const transport = imageTransport(async () => {
    await gate
    return { status: 200, data: png(), headers: { ETag: '"img-1"' } }
  })
  const api = createCommunityApi(transport)

  const pending = api.image('1')
  clearSession()
  release()
  await pending

  assert.equal(imageCache.size, 0)
})

test('signing in as another account drops the previous images', async () => {
  const { imageCache } = await import(cacheModule)
  const { applySession, applySessionUser, clearSession } = await import(sessionModule)
  imageCache.clear()
  imageCache.set('1', { url: 'data:image/png;base64,AAAA', etag: '"img-1"', bytes: 10 })

  applySession({ accessToken: 'token-a', tokenType: 'bearer', expiresIn: 60,
                 user: { id: 'user-a', username: 'a', role: 'Student', email: null } })
  assert.equal(imageCache.size, 0)

  imageCache.set('1', { url: 'data:image/png;base64,AAAA', etag: '"img-1"', bytes: 10 })
  applySessionUser({ id: 'user-a', username: 'a', role: 'Student', email: null })
  assert.equal(imageCache.size, 1, 'the same account keeps its cache')

  applySessionUser({ id: 'user-b', username: 'b', role: 'Student', email: null })
  assert.equal(imageCache.size, 0)
  clearSession()
})

test('mock mode never builds a community image client', async () => {
  const { createStudentApiClient } = await import(clientModule)
  const client = createStudentApiClient({ mode: 'mock' })

  assert.equal(client.community, null)
})
