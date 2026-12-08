import { mockApplications, mockCompetitions, mockTeam } from '@codestrike/contracts/mock'
import type { ApiRequest, ApiTransport, SkillDto } from '@codestrike/contracts'
import { ApiError } from '@codestrike/contracts/http'

const routes: Record<string, unknown> = {
  '/dashboard': {
    competitionCount: mockCompetitions.length,
    pendingApplicationCount: mockApplications.filter((item) => item.status === 'Pending').length,
    activeTeamCount: mockTeam.lifecycle === 'Active' ? 1 : 0,
    moderationCount: 3,
    competitions: mockCompetitions,
  },
}

const SKILL_NAME_MAX_LENGTH = 100

/**
 * The mock catalog stands in for the administrator-maintained table. Ids are
 * stable for the lifetime of the transport, so renaming a skill keeps every
 * reference that already points at it (AC-08).
 */
const skills: SkillDto[] = [
  { id: 'mock-skill-cad', name: 'CAD' },
  { id: 'mock-skill-data-visualization', name: 'Data Visualization' },
  { id: 'mock-skill-java', name: 'Java' },
  { id: 'mock-skill-mathematical-modeling', name: 'Mathematical Modeling' },
  { id: 'mock-skill-product-design', name: 'Product Design' },
  { id: 'mock-skill-python', name: 'Python' },
  { id: 'mock-skill-research', name: 'Research' },
  { id: 'mock-skill-vue', name: 'Vue' },
]

let nextSkillId = 1

function invalidFields(): ApiError {
  return new ApiError('Invalid request fields.', {
    kind: 'http',
    status: 422,
    code: 'VALIDATION_ERROR',
  })
}

/** Mirrors SkillWrite: length is bounded before trimming, and a blank name is rejected. */
function normalizeSkillName(value: unknown): string {
  if (typeof value !== 'string' || value.length > SKILL_NAME_MAX_LENGTH) throw invalidFields()
  const name = value.trim()
  if (!name) throw invalidFields()
  return name
}

/** The backend compares names case-insensitively and lets a skill keep its own name. */
function assertNameIsFree(name: string, selfId?: string): void {
  const clash = skills.find(skill => skill.id !== selfId && skill.name.toLowerCase() === name.toLowerCase())
  if (clash) {
    throw new ApiError('Skill name already exists.', { kind: 'http', status: 409, code: 'SKILL_EXISTS' })
  }
}

function bodyOf(request: ApiRequest): Record<string, unknown> {
  return request.body && typeof request.body === 'object' ? (request.body as Record<string, unknown>) : {}
}

export class MockTransport implements ApiTransport {
  async request<T>(request: ApiRequest): Promise<T> {
    if (request.path === '/skills' || request.path.startsWith('/skills/')) {
      return JSON.parse(JSON.stringify(this.handleSkills(request))) as T
    }
    const data = routes[request.path]
    if (data === undefined) throw new Error(`No mock registered for ${request.path}`)
    return JSON.parse(JSON.stringify(data)) as T
  }

  private handleSkills(request: ApiRequest): SkillDto | SkillDto[] {
    const method = request.method ?? 'GET'
    if (request.path === '/skills') {
      if (method === 'GET') return [...skills].sort((a, b) => a.name.localeCompare(b.name))
      if (method === 'POST') {
        const name = normalizeSkillName(bodyOf(request).name)
        assertNameIsFree(name)
        const created: SkillDto = { id: `mock-skill-new-${nextSkillId++}`, name }
        skills.push(created)
        return created
      }
    }
    if (method === 'PATCH') {
      const skillId = decodeURIComponent(request.path.slice('/skills/'.length))
      const skill = skills.find(item => item.id === skillId)
      if (!skill) throw new ApiError('Skill not found.', { kind: 'http', status: 404, code: 'NOT_FOUND' })
      const name = normalizeSkillName(bodyOf(request).name)
      assertNameIsFree(name, skillId)
      skill.name = name
      return skill
    }
    throw new Error(`No mock registered for ${method} ${request.path}`)
  }
}
