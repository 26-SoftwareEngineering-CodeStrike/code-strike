import type {
  ApiTransport, CommunityCommentDto, CommunityPostDto, CommunityPostInput,
  CompetitionSubmissionDto, CompetitionSubmissionInput, PostInteractionKind, PostInteractionsDto, UserDto,
} from '@codestrike/contracts'
import { imageDataUrl } from './community-images'
import { imageCache } from './image-cache'

/** Response headers arrive with the platform's own casing, so they are matched case-insensitively. */
function readHeader(headers: Record<string, string>, name: string): string | null {
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === name) return headers[key]
  }
  return null
}

export function ownsContent(user: UserDto | null, row: {username: string}): boolean {
  return user?.role === 'Student' && user.username === row.username
}

export function postPayload(text: string, linkText: string, previews: string[]): CommunityPostInput {
  const links = linkText.split(/\r?\n/).map(value => value.trim()).filter(Boolean)
  if (links.length > 20) throw new Error('Use up to 20 links.')
  if (links.some(link => !/^https?:\/\/[^\s/]+(?:[/?#]\S*)?$/i.test(link) || link.length > 2048)) {
    throw new Error('Enter a full HTTP or HTTPS link on each line.')
  }
  if (!text.trim() && !links.length && !previews.length) throw new Error('Add text, a link or an image.')
  return { text: text.trim(), links, images: previews.map(url => ({dataBase64: url.slice(url.indexOf(',') + 1)})) }
}

export function createCommunityApi(transport: ApiTransport) {
  const id = encodeURIComponent
  const required = { auth: 'required' } as const

  async function list<T>(path: string, privateList = false): Promise<T[]> {
    const limit = 100
    const rows: T[] = []
    for (let offset = 0; ; offset += limit) {
      const page = await transport.request<T[]>({
        path, auth: privateList ? 'required' : 'optional', query: { offset, limit },
      })
      rows.push(...page)
      if (page.length < limit) return rows
    }
  }

  const myPosts = () => list<CommunityPostDto>('/me/posts', true)
  const myFavorites = () => list<CommunityPostDto>('/me/favorites', true)

  return {
    myPosts,
    myFavorites,
    async feed(competitionId: string, signedIn: boolean) {
      const [published, mine] = await Promise.all([
        list<CommunityPostDto>(`/competitions/${id(competitionId)}/posts`),
        signedIn ? myPosts() : [],
      ])
      const visible = new Set(published.map(post => post.revisionId))
      const personal = mine.filter(post => post.competitionId === competitionId && !visible.has(post.revisionId))
      return { published, personal }
    },
    async thread(postId: string, ownVersion: boolean, signedIn: boolean) {
      const path = `/posts/${id(postId)}`
      const post = ownVersion
        ? (signedIn ? (await myPosts()).find(row => row.id === postId) : null)
        : await transport.request<CommunityPostDto>({ path })
      if (!post) throw new Error('This version is unavailable for the current account.')
      if (post.status !== 'Approved') return { post, comments: [], interactions: null }
      const [comments, interactions] = await Promise.all([
        list<CommunityCommentDto>(path + '/comments'),
        signedIn ? transport.request<PostInteractionsDto>({path: path + '/interactions', ...required}) : null,
      ])
      return { post, comments, interactions }
    },
    async latestPost(postId: string) {
      const post = (await myPosts()).find(row => row.id === postId)
      if (!post) throw new Error('Only the author can edit this post.')
      return post
    },
    createPost: (competitionId: string, body: CommunityPostInput) =>
      transport.request<CommunityPostDto>({path: `/competitions/${id(competitionId)}/posts`, method: 'POST', body, ...required}),
    editPost: (postId: string, body: CommunityPostInput) =>
      transport.request<CommunityPostDto>({path: `/posts/${id(postId)}/update`, method: 'POST', body, ...required}),
    deletePost: (postId: string) =>
      transport.request<void>({path: `/posts/${id(postId)}`, method: 'DELETE', ...required}),
    comment: (postId: string, text: string, parentId: string | null) =>
      transport.request<CommunityCommentDto>({path: `/posts/${id(postId)}/comments`, method: 'POST', body: {text, parentId}, ...required}),
    editComment: (commentId: string, text: string) =>
      transport.request<CommunityCommentDto>({path: `/comments/${id(commentId)}/update`, method: 'POST', body: {text}, ...required}),
    deleteComment: (commentId: string) =>
      transport.request<void>({path: `/comments/${id(commentId)}`, method: 'DELETE', ...required}),
    interact: (postId: string, kind: PostInteractionKind, enabled: boolean) =>
      transport.request<{kind: PostInteractionKind; active: boolean}>({
        path: `/posts/${id(postId)}/interactions/${kind}`, method: enabled ? 'PUT' : 'DELETE', ...required,
      }),
    async image(imageId: string) {
      const key = id(imageId)
      const path = `/images/${key}`
      const headers = { Accept: 'image/png, image/jpeg' }
      if (typeof transport.requestWithResponse !== 'function') {
        // Without the status and headers of the answer the client cannot revalidate, so
        // nothing is stored and nothing is reused: every read reaches the server.
        return imageDataUrl(await transport.request<ArrayBuffer>({ path, headers }))
      }

      const read = async (conditional: boolean): Promise<string> => {
        const cached = imageCache.get(key)
        const generation = imageCache.generation
        const response = await transport.requestWithResponse!<ArrayBuffer>({
          path,
          headers: conditional && cached?.etag ? { ...headers, 'If-None-Match': cached.etag } : headers,
        })
        if (response.status === 304) {
          // The server re-authorised the image and its bytes are unchanged. The entry is
          // only reusable while it still belongs to the session that started the read:
          // a logout during the await must not hand back the previous session's bytes.
          if (cached && imageCache.generation === generation) return cached.url
          return read(false)
        }
        const url = imageDataUrl(response.data)
        const cacheControl = readHeader(response.headers, 'cache-control')
        const storable = !/no-store/i.test(cacheControl ?? '')
        if (storable && imageCache.generation === generation) {
          imageCache.set(key, { url, etag: readHeader(response.headers, 'etag'), bytes: url.length })
        }
        return url
      }

      try {
        return await read(true)
      } catch (error) {
        // A denial or a failure must not leave a stale copy behind.
        imageCache.delete(key)
        throw error
      }
    },
    submissions: () => list<CompetitionSubmissionDto>('/competition-submissions/me', true),
    saveSubmission: (body: CompetitionSubmissionInput, submissionId?: string) =>
      transport.request<CompetitionSubmissionDto>({
        path: submissionId ? `/competition-submissions/${id(submissionId)}/update` : '/competition-submissions',
        method: 'POST', body, ...required,
      }),
    withdrawSubmission: (submissionId: string) =>
      transport.request<void>({path: `/competition-submissions/${id(submissionId)}`, method: 'DELETE', ...required}),
  }
}

export type CommunityApi = ReturnType<typeof createCommunityApi>
