/**
 * Bounded, pagination-aware revision lookup.
 *
 * The moderation queues are served from a persistent database, so a revision
 * created by a test is not guaranteed to sit in the first page of its queue.
 * This walks the queue with the cursor the client already exposes
 * (`nextOffset`) instead of assuming the target is on page one.
 */

/**
 * @param {{ listRevisions: Function }} api
 * @param {string} queue
 * @param {string} status
 * @param {string} revisionId
 * @param {{ pageSize?: number, maxPages?: number }} [options]
 */
export async function findRevision(api, queue, status, revisionId, options = {}) {
  const pageSize = options.pageSize ?? 50
  const maxPages = options.maxPages ?? 50
  let offset = 0
  const visited = new Set()

  for (let page = 0; page < maxPages; page += 1) {
    // A cursor that repeats or fails to advance would loop forever.
    if (visited.has(offset)) return undefined
    visited.add(offset)

    const { items, nextOffset } = await api.listRevisions(queue, status, offset, pageSize)
    const found = items.find((item) => item.revisionId === revisionId)
    if (found) return found

    if (typeof nextOffset !== 'number' || nextOffset <= offset) return undefined
    offset = nextOffset
  }
  return undefined
}
