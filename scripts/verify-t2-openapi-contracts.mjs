import { readFile } from 'node:fs/promises'

const baseUrl = process.env.CODE_STRIKE_API_BASE_URL ?? 'http://127.0.0.1:8000/api/v1'
const repoRoot = new URL('../', import.meta.url)
const capturedPath = new URL(
  'docs/evidence/assignment5-alpha/sprint-new/openapi.json',
  repoRoot,
)
const dtoSourcePaths = [
  new URL('packages/api-contracts/src/api/dto.ts', repoRoot),
  new URL('packages/api-contracts/src/api/community.ts', repoRoot),
  new URL('packages/api-contracts/src/api/notifications.ts', repoRoot),
  new URL('packages/api-contracts/src/api/admin.ts', repoRoot),
  new URL('packages/api-contracts/src/types.ts', repoRoot),
]

/** Shared DTO name -> served OpenAPI schema name. */
const MAPPING = {
  HealthResponse: 'HealthResponse',
  CompetitionDetailDto: 'CompetitionDetail',
  TeamDto: 'TeamOut',
  SkillDto: 'SkillOut',
  SkillCreateRequest: 'SkillWrite',
  SkillUpdateRequest: 'SkillWrite',
  ApplicationDto: 'ApplicationOut',
  ApplicantPreviewDto: 'ApplicantPreview',
  ReviewDto: 'ReviewOut',
  MemberDto: 'MemberOut',
  ContactDto: 'ContactOut',
  UserDto: 'UserOut',
  TokenDto: 'TokenOut',
  PlannerItemDto: 'ItemOut',
  PlannerItemPageDto: 'ItemPage',
  PlannerCreateResultDto: 'CreateResult',
  PlannerSkippedOccurrenceDto: 'SkippedOccurrence',
  PlannerTimetable: 'TimetableOut',
  SchoolPeriod: 'PeriodOut',
  NotificationReadRequest: 'ReadState',
  NotificationsReadAllDto: 'NotificationsReadAllOut',
  CommunityPostDto: 'PostOut',
  CommunityCommentDto: 'CommentOut',
  PostInteractionsDto: 'InteractionState',
}

/** Reads the property names of every exported interface in the shared contract sources. */
async function readDtoContracts() {
  const contracts = new Map()
  const interfacePattern = /export interface (\w+)(?:\s+extends\s+(\w+))?\s*\{([\s\S]*?)\n\}/g
  for (const sourcePath of dtoSourcePaths) {
    const source = await readFile(sourcePath, 'utf8')
    let match
    while ((match = interfacePattern.exec(source)) !== null) {
      const [, name, parent, body] = match
      const properties = [...body.matchAll(/^\s{2}(\w+)\??:/gm)].map((entry) => entry[1])
      contracts.set(name, { properties, parent })
    }
  }
  for (const contract of contracts.values()) {
    const inherited = contract.parent ? contracts.get(contract.parent) : undefined
    contract.properties = [...(inherited?.properties ?? []), ...contract.properties]
  }
  return contracts
}

function countOperations(paths) {
  let total = 0
  for (const operations of Object.values(paths)) {
    for (const method of Object.keys(operations)) {
      if (['get', 'post', 'put', 'patch', 'delete'].includes(method)) total += 1
    }
  }
  return total
}

const served = await (await fetch(`${baseUrl}/openapi.json`)).json()
const captured = JSON.parse(await readFile(capturedPath, 'utf8'))
const schemas = served.components.schemas
const contracts = await readDtoContracts()

const failures = []
const lines = []

lines.push(`openapi version : ${served.openapi}`)
lines.push(`paths / ops     : ${Object.keys(served.paths).length} / ${countOperations(served.paths)}`)
lines.push(`schemas         : ${Object.keys(schemas).length}`)
lines.push(`dto mappings    : ${Object.keys(MAPPING).length}`)
lines.push('--- shared DTO against the served schema ---')

for (const [dtoName, schemaName] of Object.entries(MAPPING)) {
  const schema = schemas[schemaName]
  if (!schema) {
    failures.push(`served schema ${schemaName} is missing`)
    continue
  }
  const contract = contracts.get(dtoName)
  if (!contract) {
    failures.push(`shared DTO ${dtoName} is missing from the contract sources`)
    continue
  }
  const properties = schema.properties ?? {}
  const required = schema.required ?? []
  const problems = []

  for (const property of required) {
    if (!contract.properties.includes(property)) {
      problems.push(`required property ${property} is not carried by ${dtoName}`)
    }
  }
  for (const property of Object.keys(properties)) {
    if (!contract.properties.includes(property)) {
      problems.push(`served property ${property} is not carried by ${dtoName}`)
    }
  }

  lines.push(`${problems.length === 0 ? 'PASS' : 'FAIL'}: ${dtoName} <-> ${schemaName} (${contract.properties.length} properties)`)
  for (const problem of problems) {
    lines.push(`      ${problem}`)
    failures.push(`${dtoName} <-> ${schemaName}: ${problem}`)
  }
}

lines.push('--- skill catalog endpoint contracts ---')

/** Each skills operation must advertise the schema the admin client actually consumes. */
const skillEndpoints = [
  { path: '/api/v1/skills', method: 'get', status: '200', expect: { items: '#/components/schemas/SkillOut' } },
  { path: '/api/v1/skills', method: 'post', status: '201', expect: { ref: '#/components/schemas/SkillOut' }, body: '#/components/schemas/SkillWrite' },
  { path: '/api/v1/skills/{skill_id}', method: 'patch', status: '200', expect: { ref: '#/components/schemas/SkillOut' }, body: '#/components/schemas/SkillWrite' },
]
for (const endpoint of skillEndpoints) {
  const operation = served.paths[endpoint.path]?.[endpoint.method]
  if (!operation) {
    failures.push(`missing ${endpoint.method.toUpperCase()} ${endpoint.path}`)
    continue
  }
  const responseSchema = operation.responses?.[endpoint.status]?.content?.['application/json']?.schema
  const problems = []
  if (endpoint.expect.ref && responseSchema?.$ref !== endpoint.expect.ref) {
    problems.push(`response ${endpoint.status} should reference ${endpoint.expect.ref}`)
  }
  if (endpoint.expect.items && responseSchema?.items?.$ref !== endpoint.expect.items) {
    problems.push(`response ${endpoint.status} should be an array of ${endpoint.expect.items}`)
  }
  if (endpoint.body) {
    const requestSchema = operation.requestBody?.content?.['application/json']?.schema
    if (requestSchema?.$ref !== endpoint.body) {
      problems.push(`request body should reference ${endpoint.body}`)
    }
  }
  const label = `${endpoint.method.toUpperCase()} ${endpoint.path}`
  lines.push(`${problems.length === 0 ? 'PASS' : 'FAIL'}: ${label}`)
  for (const problem of problems) {
    lines.push(`      ${problem}`)
    failures.push(`${label}: ${problem}`)
  }
}

lines.push('--- bulk mark-as-read endpoint contract ---')

/** The literal `read-all` route must win over `/{notification_id}` and advertise its own schema. */
const readAllOperation = served.paths['/api/v1/notifications/read-all']?.post
const readAllProblems = []
if (!readAllOperation) {
  readAllProblems.push('missing POST /api/v1/notifications/read-all')
} else {
  const responseSchema = readAllOperation.responses?.['200']?.content?.['application/json']?.schema
  if (responseSchema?.$ref !== '#/components/schemas/NotificationsReadAllOut') {
    readAllProblems.push('response 200 should reference NotificationsReadAllOut')
  }
  if (readAllOperation.requestBody) {
    readAllProblems.push('the bulk route takes no request body')
  }
  const readAllSchema = schemas.NotificationsReadAllOut
  if (!readAllSchema) {
    readAllProblems.push('served schema NotificationsReadAllOut is missing')
  } else {
    for (const property of ['updatedCount', 'unreadCount']) {
      if (!readAllSchema.properties?.[property]) {
        readAllProblems.push(`the response must document ${property}`)
      }
      if (!readAllSchema.required?.includes(property)) {
        readAllProblems.push(`${property} must stay required`)
      }
    }
  }
}
lines.push(`${readAllProblems.length === 0 ? 'PASS' : 'FAIL'}: POST /api/v1/notifications/read-all`)
for (const problem of readAllProblems) {
  lines.push(`      ${problem}`)
  failures.push(`POST /api/v1/notifications/read-all: ${problem}`)
}

lines.push('--- captured document against the served document ---')
const capturedPaths = Object.keys(captured.paths).length
const capturedSchemas = Object.keys(captured.components.schemas).length
const servedPaths = Object.keys(served.paths).length
const servedSchemas = Object.keys(schemas).length
// Preserve the original sprint capture. Check names and methods, including the
// new personal interaction endpoint, so a missing route cannot be masked by an addition.
const expectedPaths = {
  ...captured.paths,
  '/api/v1/posts/{post_id}/interactions': { get: {} },
  '/api/v1/planner/timetable': { get: {} },
  '/api/v1/profiles/me/update': { post: {} },
  '/api/v1/competition-submissions/{submission_id}/update': { post: {} },
  '/api/v1/posts/{post_id}/update': { post: {} },
  '/api/v1/comments/{comment_id}/update': { post: {} },
  '/api/v1/notifications/{notification_id}/update': { post: {} },
  '/api/v1/notifications/read-all': { post: {} },
  '/api/v1/planner/items/{item_id}/update': { post: {} },
  // B5a: readiness sits next to the database-free liveness probe.
  '/api/v1/ready': { get: {} },
}
for (const [path, operations] of Object.entries(expectedPaths)) {
  for (const method of Object.keys(operations)) {
    if (!served.paths[path]?.[method]) failures.push(`missing ${method.toUpperCase()} ${path}`)
  }
}
if (Object.keys(expectedPaths).length !== servedPaths) failures.push('unexpected path count')
const expectedSchemas = [
  ...Object.keys(captured.components.schemas),
  'InteractionState',
  'TimetableOut',
  'PeriodOut',
  'ReadinessResponse',
  'ReadinessUnavailable',
  'NotificationsReadAllOut',
]
for (const name of expectedSchemas) if (!schemas[name]) failures.push(`missing schema ${name}`)
if (expectedSchemas.length !== servedSchemas) failures.push('unexpected schema count')

lines.push('--- readiness contract ---')
/** /ready must advertise both answers, and the 503 body must stay the documented envelope. */
const readyOperation = served.paths['/api/v1/ready']?.get
const readyProblems = []
if (readyOperation) {
  const okSchema = readyOperation.responses?.['200']?.content?.['application/json']?.schema
  const unavailableSchema = readyOperation.responses?.['503']?.content?.['application/json']?.schema
  if (okSchema?.$ref !== '#/components/schemas/ReadinessResponse') {
    readyProblems.push('response 200 should reference ReadinessResponse')
  }
  if (unavailableSchema?.$ref !== '#/components/schemas/ReadinessUnavailable') {
    readyProblems.push('response 503 should reference ReadinessUnavailable')
  }
  const unavailable = schemas.ReadinessUnavailable?.properties ?? {}
  if (unavailable.code?.const !== 'DATABASE_UNAVAILABLE') {
    readyProblems.push('the 503 code must stay DATABASE_UNAVAILABLE')
  }
  for (const property of ['code', 'message']) {
    if (!unavailable[property]) readyProblems.push(`the 503 body must document ${property}`)
  }
}
lines.push(`${readyProblems.length === 0 ? 'PASS' : 'FAIL'}: GET /api/v1/ready`)
for (const problem of readyProblems) {
  lines.push(`      ${problem}`)
  failures.push(`GET /api/v1/ready: ${problem}`)
}
lines.push(`captured paths/schemas : ${capturedPaths}/${capturedSchemas}`)
lines.push(`served   paths/schemas : ${servedPaths}/${servedSchemas}`)

console.log(lines.join('\n'))
console.log(`RESULT: ${failures.length === 0 ? 'PASS' : 'FAIL'} (${failures.length} failures)`)
for (const failure of failures) console.log(`  - ${failure}`)
process.exit(failures.length === 0 ? 0 : 1)
