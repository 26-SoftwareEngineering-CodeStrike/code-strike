/**
 * B4 behaviour tests for the competition discovery page, the competition detail
 * page and the captain review page.
 *
 * The three screens are single-file components, so this file installs a small
 * module-customisation hook before anything is imported:
 *
 *  - `*.vue` imported from a `*.test.mjs` file is compiled (script blocks with
 *    the TypeScript compiler, template with `@vue/compiler-dom`) into a real
 *    Vue component and mounted with a custom `createRenderer` host, so the
 *    assertions exercise the page's own watchers, timers and computed state
 *    rather than a grep of its source;
 *  - child `.vue` imports are replaced by a stub component, so mounting a page
 *    does not also run the header and the bottom navigation;
 *  - `@dcloudio/uni-app` is replaced by a recorder that keeps `onLoad`/`onShow`
 *    hooks so a test can fire them;
 *  - `@codestrike/contracts` is re-exported with `currentTransportConfig`
 *    reading a per-test value, because `import.meta.env` does not exist under
 *    Node and would otherwise pin every page to Mock mode.
 *
 * The API itself is the real student client: only the `uni.request` bridge is
 * replaced by an in-process fake of the backend routes.
 */
import assert from 'node:assert/strict'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire, register } from 'node:module'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HOOKS_SOURCE = "import { readFileSync } from 'node:fs'\nimport { fileURLToPath, pathToFileURL } from 'node:url'\nimport { dirname, resolve as resolvePath } from 'node:path'\n\nlet cfg = null\nlet ts = null\nlet dom = null\n\nexport function initialize(data) {\n  cfg = data\n}\n\nasync function typescript() {\n  if (ts === null) ts = (await import(cfg.typescriptUrl)).default\n  return ts\n}\n\nasync function compilerDom() {\n  if (dom === null) dom = await import(cfg.compilerDomUrl)\n  return dom\n}\n\nfunction stripMacro(source, name, replacement) {\n  let out = ''\n  let index = 0\n  for (;;) {\n    const at = source.indexOf(name + '<', index)\n    if (at === -1) {\n      out += source.slice(index)\n      return out\n    }\n    let depth = 0\n    let cursor = at + name.length\n    for (; cursor < source.length; cursor += 1) {\n      const ch = source[cursor]\n      if (ch === '<') depth += 1\n      else if (ch === '>') {\n        depth -= 1\n        if (depth === 0) break\n      }\n    }\n    let end = cursor + 1\n    while (end < source.length && /\\s/.test(source[end])) end += 1\n    if (source[end] !== '(') {\n      out += source.slice(index, end)\n      index = end\n      continue\n    }\n    const close = source.indexOf(')', end)\n    out += source.slice(index, at) + replacement\n    index = close + 1\n  }\n}\n\n/**\n * Replaces  with the setup argument and reports the\n * declared property names, so the compiled component can declare real props.\n */\nfunction replaceDefineProps(source) {\n  let out = ''\n  let index = 0\n  const names = []\n  for (;;) {\n    const at = source.indexOf('defineProps<', index)\n    if (at === -1) {\n      out += source.slice(index)\n      break\n    }\n    let depth = 0\n    let cursor = at + 'defineProps'.length\n    for (; cursor < source.length; cursor += 1) {\n      const ch = source[cursor]\n      if (ch === '<') depth += 1\n      else if (ch === '>') {\n        depth -= 1\n        if (depth === 0) break\n      }\n    }\n    const inner = source.slice(at + 'defineProps<'.length, cursor)\n    const propertyPattern = /([A-Za-z_$][\\w$]*)\\s*\\??\\s*:/g\n    let match\n    while ((match = propertyPattern.exec(inner)) !== null) names.push(match[1])\n    let end = cursor + 1\n    while (end < source.length && /\\s/.test(source[end])) end += 1\n    const close = source.indexOf(')', end)\n    out += source.slice(index, at) + '__props'\n    index = close + 1\n  }\n  return { source: out, names }\n}\n\nfunction splitImports(body) {\n  const imports = []\n  const rest = []\n  const lines = body.split('\\n')\n  for (let i = 0; i < lines.length; i += 1) {\n    const line = lines[i]\n    if (/^\\s*import\\s/.test(line)) {\n      let block = line\n      while (\n        !/from\\s+['\"][^'\"]+['\"]\\s*;?\\s*$/.test(block) &&\n        !/^\\s*import\\s+['\"][^'\"]+['\"]\\s*;?\\s*$/.test(block)\n      ) {\n        i += 1\n        if (i >= lines.length) break\n        block += '\\n' + lines[i]\n      }\n      imports.push(block)\n      continue\n    }\n    rest.push(line)\n  }\n  return { imports, body: rest.join('\\n') }\n}\n\nfunction importedNames(importLine) {\n  if (/^\\s*import\\s+type\\s/.test(importLine)) return []\n  const match = /^\\s*import\\s+([\\s\\S]*?)\\s+from\\s+/.exec(importLine)\n  if (!match) return []\n  const clause = match[1].trim()\n  const names = []\n  const braced = /\\{([\\s\\S]*)\\}/.exec(clause)\n  if (braced) {\n    for (const part of braced[1].split(',')) {\n      const cleaned = part.trim()\n      if (!cleaned || cleaned.startsWith('type ')) continue\n      names.push(cleaned.split(/\\s+as\\s+/).pop().trim())\n    }\n  }\n  const head = clause.split('{')[0].replace(/,\\s*$/, '').trim()\n  if (head && !head.startsWith('*')) names.push(head)\n  const star = /\\*\\s+as\\s+([\\w$]+)/.exec(clause)\n  if (star) names.push(star[1])\n  return names\n}\n\nasync function collectBindings(body) {\n  const compiler = await typescript()\n  const file = compiler.createSourceFile('body.ts', body, compiler.ScriptTarget.ES2022, true, compiler.ScriptKind.TS)\n  const names = []\n  const pushName = (name) => {\n    if (compiler.isIdentifier(name)) names.push(name.text)\n    else if (compiler.isObjectBindingPattern(name) || compiler.isArrayBindingPattern(name)) {\n      for (const element of name.elements) {\n        if (compiler.isBindingElement(element)) pushName(element.name)\n      }\n    }\n  }\n  for (const statement of file.statements) {\n    if (compiler.isVariableStatement(statement)) {\n      for (const declaration of statement.declarationList.declarations) pushName(declaration.name)\n    } else if (compiler.isFunctionDeclaration(statement) && statement.name) {\n      names.push(statement.name.text)\n    }\n  }\n  return names\n}\n\nasync function compileSfc(source, url) {\n  const compiler = await typescript()\n  const blocks = []\n  const pattern = /<script([^>]*)>([\\s\\S]*?)<\\/script>/g\n  let match\n  while ((match = pattern.exec(source)) !== null) {\n    blocks.push({ attrs: match[1], content: match[2] })\n  }\n  let plain = ''\n  let setup = ''\n  for (const block of blocks) {\n    if (/setup/.test(block.attrs)) setup += block.content\n    else plain += block.content\n  }\n  const templateMatch = /<template>([\\s\\S]*)<\\/template>/.exec(source)\n  const template = templateMatch ? templateMatch[1] : ''\n\n  const hoisted = splitImports(setup)\n  const keptImports = []\n  const componentImports = []\n  const componentNames = []\n  for (const line of hoisted.imports) {\n    const vueImport = /^\\s*import\\s+([\\w$]+)\\s+from\\s+['\"]([^'\"]+\\.vue)['\"]/.exec(line)\n    if (vueImport) {\n      componentImports.push(\n        'import __b4_component_' + vueImport[1] + ' from ' + JSON.stringify(cfg.componentStubUrl),\n      )\n      componentNames.push(vueImport[1])\n      continue\n    }\n    keptImports.push(line)\n  }\n\n  const declared = replaceDefineProps(hoisted.body)\n  const body = stripMacro(declared.source, 'defineEmits', '__emit')\n  const bindings = await collectBindings(body)\n  const importBindings = []\n  for (const line of keptImports) {\n    for (const name of importedNames(line)) {\n      if (!bindings.includes(name) && !importBindings.includes(name)) importBindings.push(name)\n    }\n  }\n  const allBindings = bindings.concat(importBindings)\n\n  let renderCode = 'null'\n  if (template.trim().length > 0) {\n    const domModule = await compilerDom()\n    const compiled = domModule.compile(template, {\n      mode: 'function',\n      prefixIdentifiers: false,\n      hoistStatic: false,\n      onError: () => {},\n    })\n    renderCode = 'new Function(\"Vue\", ' + JSON.stringify(compiled.code) + ')(__b4Vue)'\n  }\n\n  const module =\n    plain +\n    '\\n' +\n    keptImports.join('\\n') +\n    '\\n' +\n    componentImports.join('\\n') +\n    '\\nimport * as __b4Vue from ' + JSON.stringify(cfg.vueUrl) + '\\n' +\n    'const __b4_render = ' + renderCode + '\\n' +\n    'export default {\\n' +\n    '  __file: ' + JSON.stringify(url) + ',\\n' +\n    '  props: ' + JSON.stringify(declared.names) + ',\\n' +\n    '  components: { ' + componentNames.map((name) => name + ': __b4_component_' + name).join(', ') + ' },\\n' +\n    '  setup(__props, { emit: __emit }) {\\n' +\n    body +\n    '\\n    return { ' + allBindings.join(', ') + ' }\\n' +\n    '  },\\n' +\n    '  render: __b4_render,\\n' +\n    '}\\n'\n  const out = compiler.transpileModule(module, {\n    compilerOptions: {\n      module: compiler.ModuleKind.ESNext,\n      target: compiler.ScriptTarget.ES2022,\n      isolatedModules: true,\n    },\n    fileName: 'component.ts',\n  })\n  return out.outputText\n}\n\nexport async function resolve(specifier, context, nextResolve) {\n  if (specifier === '@codestrike/contracts') {\n    return { url: cfg.contractsWrapperUrl, shortCircuit: true }\n  }\n  if (specifier === '@dcloudio/uni-app') {\n    return { url: cfg.uniStubUrl, shortCircuit: true }\n  }\n  if (specifier.endsWith('.vue')) {\n    const target = specifier.startsWith('file:')\n      ? fileURLToPath(specifier)\n      : resolvePath(dirname(fileURLToPath(context.parentURL)), specifier)\n    const targetUrl = pathToFileURL(target).href\n    const isEntry = context.parentURL.endsWith('.test.mjs')\n    return { url: isEntry ? targetUrl : cfg.componentStubUrl, shortCircuit: true }\n  }\n  if (specifier.endsWith('.json')) {\n    const target = specifier.startsWith('file:')\n      ? fileURLToPath(specifier)\n      : resolvePath(dirname(fileURLToPath(context.parentURL)), specifier)\n    return { url: pathToFileURL(target).href, shortCircuit: true }\n  }\n  return nextResolve(specifier, context)\n}\n\nexport async function load(url, context, nextLoad) {\n  if (url.endsWith('.vue')) {\n    const source = readFileSync(fileURLToPath(url), 'utf8')\n    return { format: 'module', source: await compileSfc(source, url), shortCircuit: true }\n  }\n  if (url.endsWith('.json')) {\n    const text = readFileSync(fileURLToPath(url), 'utf8')\n    return { format: 'module', source: 'export default ' + text, shortCircuit: true }\n  }\n  return nextLoad(url, context)\n}\n"

const APP_DIR = dirname(dirname(fileURLToPath(import.meta.url)))
const appRequire = createRequire(join(APP_DIR, 'package.json'))
const HARNESS_DIR = join(tmpdir(), `b4-discovery-harness-${process.pid}`)
mkdirSync(HARNESS_DIR, { recursive: true })

const typescriptPath = appRequire.resolve('typescript')
const vuePath = appRequire.resolve('vue')
const compilerDomPath = appRequire.resolve('@vue/compiler-dom', { paths: [dirname(vuePath)] })
const contractsUrl = pathToFileURL(
  join(APP_DIR, '..', '..', 'packages', 'api-contracts', 'src', 'index.ts'),
).href

writeFileSync(join(HARNESS_DIR, 'hooks.mjs'), HOOKS_SOURCE)
writeFileSync(
  join(HARNESS_DIR, 'contracts-wrapper.ts'),
  [
    `export * from ${JSON.stringify(contractsUrl)}`,
    'export const currentTransportConfig = () =>',
    "  globalThis.__b4Config ?? { mode: 'mock', baseUrl: 'http://127.0.0.1:8000/api/v1', timeout: 15000 }",
  ].join('\n'),
)
writeFileSync(
  join(HARNESS_DIR, 'uni-stub.ts'),
  [
    'const record = (name, fn) => {',
    '  const hooks = (globalThis.__b4UniHooks ??= {})',
    '  ;(hooks[name] ??= []).push(fn)',
    '}',
    'export function onLoad(fn) { record("onLoad", fn) }',
    'export function onShow(fn) { record("onShow", fn) }',
    'export function onHide(fn) { record("onHide", fn) }',
    'export function onReady(fn) { record("onReady", fn) }',
    'export function onUnload(fn) { record("onUnload", fn) }',
  ].join('\n'),
)
writeFileSync(
  join(HARNESS_DIR, 'component-stub.ts'),
  "export default { name: 'B4Stub', setup() { return () => null } }",
)

register(pathToFileURL(join(HARNESS_DIR, 'hooks.mjs')).href, {
  parentURL: pathToFileURL(join(APP_DIR, 'package.json')).href,
  data: {
    typescriptUrl: pathToFileURL(typescriptPath).href,
    compilerDomUrl: pathToFileURL(compilerDomPath).href,
    vueUrl: pathToFileURL(vuePath).href,
    contractsWrapperUrl: pathToFileURL(join(HARNESS_DIR, 'contracts-wrapper.ts')).href,
    uniStubUrl: pathToFileURL(join(HARNESS_DIR, 'uni-stub.ts')).href,
    componentStubUrl: pathToFileURL(join(HARNESS_DIR, 'component-stub.ts')).href,
  },
})

const { createRenderer, nextTick } = await import('vue')

process.on('exit', () => {
  try {
    rmSync(HARNESS_DIR, { recursive: true, force: true })
  } catch {
    // A leftover temporary harness directory is harmless.
  }
})

// `v-model` and `v-show` come from the DOM runtime, which asks for these two
// globals and for a root node on every element it patches.
if (typeof globalThis.Document === 'undefined') globalThis.Document = class Document {}
if (typeof globalThis.ShadowRoot === 'undefined') globalThis.ShadowRoot = class ShadowRoot {}

/** A host that records a vnode tree without needing a DOM. */
const nodeOps = {
  createElement: (tag) => ({
    tag,
    children: [],
    props: {},
    style: {},
    value: '',
    type: tag === 'input' ? 'text' : undefined,
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    removeAttribute() {},
    getRootNode: () => ({}),
  }),
  createText: (text) => ({ tag: '#text', text, children: [] }),
  createComment: (text) => ({ tag: '#comment', text, children: [] }),
  setText: (node, text) => {
    node.text = text
  },
  setElementText: (node, text) => {
    node.text = text
    node.children = []
  },
  insert: (child, parent, anchor) => {
    const list = parent.children ?? (parent.children = [])
    const at = anchor ? list.indexOf(anchor) : -1
    if (at === -1) list.push(child)
    else list.splice(at, 0, child)
    child.parent = parent
  },
  remove: (child) => {
    const list = child.parent?.children
    if (list) list.splice(list.indexOf(child), 1)
  },
  parentNode: (node) => node.parent ?? null,
  nextSibling: (node) => {
    const list = node.parent?.children ?? []
    return list[list.indexOf(node) + 1] ?? null
  },
  patchProp: (element, key, _previous, next) => {
    element.props[key] = next
  },
}

const renderer = createRenderer(nodeOps)
const vueWarnings = []

/** Mounts a compiled single-file component and exposes its setup state. */
function mount(component, props = {}) {
  globalThis.__b4UniHooks = {}
  const app = renderer.createApp(component, props)
  app.config.warnHandler = (message) => {
    // `with (_ctx)` asks the render proxy for Symbol.unscopables on every
    // access; that warning is noise, everything else is kept.
    if (!message.includes('was accessed during render but is not defined on instance')) {
      vueWarnings.push(message)
    }
  }
  const root = { tag: 'root', children: [], props: {} }
  app.mount(root)
  return { app, root, state: app._instance.setupState }
}

function textOf(node) {
  if (!node) return ''
  if (node.tag === '#text') return node.text ?? ''
  const own = node.text ?? ''
  return own + (node.children ?? []).map(textOf).join(' ')
}

function findAll(node, predicate, found = []) {
  if (!node) return found
  if (predicate(node)) found.push(node)
  for (const child of node.children ?? []) findAll(child, predicate, found)
  return found
}

function hasClass(node, name) {
  const value = node.props?.class
  if (typeof value === 'string') return value.split(/\s+/).includes(name)
  if (value && typeof value === 'object') return Boolean(value[name])
  return false
}

function settle(ms = 0) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function fireUniHook(name, options) {
  for (const hook of globalThis.__b4UniHooks?.[name] ?? []) hook(options)
}


const INDEX_PAGE = pathToFileURL(join(APP_DIR, 'src/pages/index/index.vue')).href
const DETAIL_PAGE = pathToFileURL(join(APP_DIR, 'src/pages/competition/detail.vue')).href
const REVIEW_PAGE = pathToFileURL(join(APP_DIR, 'src/pages/captain/review.vue')).href

const indexPage = (await import(INDEX_PAGE)).default
const detailPage = (await import(DETAIL_PAGE)).default
const reviewPage = (await import(REVIEW_PAGE)).default
const { t, setLocale } = await import(pathToFileURL(join(APP_DIR, 'src/i18n/index.ts')).href)
const tokenStore = await import(pathToFileURL(join(APP_DIR, 'src/api/token-store.ts')).href)

globalThis.uni = {
  getStorageSync: (key) => storage.get(key),
  setStorageSync: (key, value) => storage.set(key, value),
  removeStorageSync: (key) => storage.delete(key),
  request(options) {
    const record = { url: options.url, method: options.method ?? 'GET', data: options.data }
    requests.push(record)
    Promise.resolve()
      .then(() => respond(record))
      .then(
        (data) => options.success({ statusCode: 200, data, header: {} }),
        (error) => options.fail(error),
      )
  },
  navigateTo: (options) => navigation.push(['navigateTo', options.url]),
  redirectTo: (options) => navigation.push(['redirectTo', options.url]),
  reLaunch: (options) => navigation.push(['reLaunch', options.url]),
  switchTab: (options) => navigation.push(['switchTab', options.url]),
  navigateBack: () => navigation.push(['navigateBack']),
  showModal: (options) => modals.push(options),
  showToast: () => {},
  setNavigationBarTitle: () => {},
  setClipboardData: () => {},
  addInterceptor: () => {},
}


/**
 * A catalog larger than one backend page, so "the complete catalog" and "the
 * first page" are different things. Category `Robotics` only exists past the
 * first page, and row 0 carries a deadline in the past with a server-reported
 * `BeforeDeadline`, which only a client that trusts the server keeps open.
 */
const CATALOG = []
for (let index = 0; index < 150; index += 1) {
  CATALOG.push({
    id: `competition-${String(index).padStart(3, '0')}`,
    title: index % 10 === 0 ? `Robotics Cup ${index}` : `Campus Challenge ${index}`,
    category: index < 100 ? 'Innovation' : 'Robotics',
    registrationDeadline:
      index === 0
        ? '2020-01-01T00:00:00Z'
        : `2027-01-${String((index % 28) + 1).padStart(2, '0')}T00:00:00Z`,
    deadlineStatus: index === 0 || index % 3 !== 0 ? 'BeforeDeadline' : 'AfterDeadline',
    description: 'A competition created for the B4 discovery tests.',
    eligibilityRules: 'Open to enrolled university students.',
    maxTeamSize: 4,
    officialSourceUrl: `https://example.edu/b4-${index}`,
    coverImage: null,
    published: true,
    communityId: 'community-1',
  })
}

const requests = []
const navigation = []
const modals = []
const storage = new Map()
/** Query string -> the promise the fake backend answers with. */
const pending = new Map()
/** Query string -> resolved rows, when a test wants an out-of-order answer. */
let holdResponses = false

function searchRows(query) {
  if (!query) return CATALOG
  const needle = query.toLowerCase()
  return CATALOG.filter((row) => row.title.toLowerCase().includes(needle))
}

function respond(record) {
  const url = new URL(record.url)
  const path = url.pathname.replace('/api/v1', '')
  const query = url.searchParams.get('q') ?? ''
  if (path === '/competitions') {
    if (url.searchParams.get('scenario') === 'error') {
      throw Object.assign(new Error('boom'), { statusCode: 500 })
    }
    const offset = Number(url.searchParams.get('offset') ?? 0)
    const limit = Number(url.searchParams.get('limit') ?? 100)
    const rows = searchRows(query).slice(offset, offset + limit)
    if (holdResponses) {
      return new Promise((resolve) => pending.set(query, () => resolve(rows)))
    }
    return rows
  }
  if (path.startsWith('/competitions/') && path.endsWith('/recruitments')) return []
  if (path.startsWith('/competitions/')) {
    const id = path.slice('/competitions/'.length)
    return {
      ...CATALOG[0],
      id,
      communityId: 'community-1',
    }
  }
  if (path === '/teams/team-b4/applications') {
    return [
      {
        id: 'application-b4-1',
        competitionId: 'competition-000',
        teamId: 'team-b4',
        teamName: 'B4 Squad',
        createdAt: '2026-11-01T10:00:00Z',
        status: 'Pending',
        match: 'Matched',
        highlightName: false,
        applicant: {
          name: 'Applicant One',
          college: 'Computer Science',
          sex: 'Female',
          skills: [{ id: 'skill-1', name: 'Python' }],
          briefCv: 'Built a campus navigation prototype.',
        },
      },
    ]
  }
  if (path === '/applications/application-b4-1/decision') return { id: 'application-b4-1' }
  if (path === '/auth/me') return { id: 'user-b4', username: 'b4_captain', role: 'Student' }
  throw new Error(`unexpected request ${record.method} ${path}`)
}

function setMode(mode) {
  globalThis.__b4Config = {
    mode,
    baseUrl: 'http://127.0.0.1:8000/api/v1',
    timeout: 15000,
  }
}

function competitionRequests() {
  return requests
    .filter((record) => record.url.includes('/competitions?'))
    .map((record) => {
      const url = new URL(record.url)
      return {
        q: url.searchParams.get('q'),
        offset: url.searchParams.get('offset'),
        limit: url.searchParams.get('limit'),
      }
    })
}

async function mountIndex(mode = 'api', wait = 20) {
  setMode(mode)
  requests.length = 0
  const mounted = mount(indexPage)
  // The Mock transport answers after its own 240 ms latency.
  await settle(wait)
  return mounted
}

test('the first paint walks every page of the catalog and builds the chips from the complete set', async () => {
  const { app, state } = await mountIndex('api')

  const paged = competitionRequests()
  assert.deepEqual(paged, [
    { q: null, offset: '0', limit: '100' },
    { q: null, offset: '100', limit: '100' },
  ])
  // `Robotics` only exists on the second page, so a first-page facet would miss it.
  assert.deepEqual(state.categories, ['Innovation', 'Robotics'])
  assert.equal(state.competitions.length, 150)
  assert.equal(state.filteredCompetitions.length, 150)
  assert.equal(state.loading, false)

  app.unmount()
})

test('a burst of keystrokes issues exactly one search request, and only after the debounce interval', async () => {
  const { app, state } = await mountIndex('api')
  const before = requests.length

  state.query = 'r'
  await nextTick()
  state.query = 'ro'
  await nextTick()
  state.query = 'rob'
  await nextTick()
  state.query = 'robotics'
  await nextTick()

  // Inside the 300 ms debounce window nothing may reach the network.
  await settle(200)
  assert.equal(requests.length, before)

  await settle(250)
  const searches = competitionRequests().filter((entry) => entry.q !== null)
  assert.equal(searches.length, 1)
  assert.equal(searches[0].q, 'robotics')
  assert.equal(state.filteredCompetitions.length, 15)
  assert.equal(
    state.filteredCompetitions.every((item) => item.title.includes('Robotics Cup')),
    true,
  )

  app.unmount()
})

test('a stale search response arriving after a newer one never overwrites the newer results', async () => {
  const { app, state } = await mountIndex('api')
  holdResponses = true

  state.query = 'challenge 1'
  await nextTick()
  await settle(350)
  const staleQuery = 'challenge 1'

  state.query = 'robotics'
  await nextTick()
  await settle(350)

  // The newer request is answered first.
  pending.get('robotics')()
  await settle(10)
  const newest = state.filteredCompetitions.map((item) => item.id)
  assert.equal(newest.length, 15)
  assert.equal(newest.every((id) => Number(id.slice(-3)) % 10 === 0), true)

  // The older answer now arrives and must be discarded.
  pending.get(staleQuery)()
  await settle(20)
  assert.deepEqual(
    state.filteredCompetitions.map((item) => item.id),
    newest,
  )
  assert.equal(state.loading, false)

  holdResponses = false
  app.unmount()
})

test('the category chips are cached: later searches narrow the rows but never refetch the facet', async () => {
  const { app, state } = await mountIndex('api')
  const before = competitionRequests().filter((entry) => entry.q === null).length

  state.query = 'robotics'
  await nextTick()
  await settle(350)

  const unfilteredAfter = competitionRequests().filter((entry) => entry.q === null).length
  assert.equal(unfilteredAfter, before)
  assert.deepEqual(state.categories, ['Innovation', 'Robotics'])

  state.categoryFilter = 'Robotics'
  await nextTick()
  assert.equal(state.filteredCompetitions.length, 5)

  app.unmount()
})

test('the deadline filter trusts the server status instead of recomputing it from the timestamp', async () => {
  const { app, state } = await mountIndex('api')

  state.deadlineFilter = 'open'
  await nextTick()
  const open = state.filteredCompetitions
  assert.equal(open.every((item) => item.deadlineStatus === 'BeforeDeadline'), true)
  // Row 0 has a 2020 deadline but the server still reports it open.
  assert.equal(open.some((item) => item.id === 'competition-000'), true)

  state.deadlineFilter = 'closed'
  await nextTick()
  const closed = state.filteredCompetitions
  assert.equal(closed.length, 49)
  assert.equal(closed.every((item) => item.deadlineStatus === 'AfterDeadline'), true)

  state.deadlineFilter = 'all'
  await nextTick()
  assert.equal(state.filteredCompetitions.length, 150)

  app.unmount()
})

test('"nearest" sorts by deadline ascending with an id tie-break, "latest" keeps the server order', async () => {
  const { app, state } = await mountIndex('api')

  state.sortFilter = 'nearest'
  await nextTick()
  const nearest = state.filteredCompetitions
  const deadlines = nearest.map((item) => Date.parse(item.registrationDeadline))
  for (let index = 1; index < deadlines.length; index += 1) {
    assert.equal(deadlines[index - 1] <= deadlines[index], true)
  }
  assert.equal(nearest[0].id, 'competition-000')
  // Ties on the same day are broken by id, not by arrival order.
  const sameDay = nearest.filter((item) => item.registrationDeadline === '2027-01-02T00:00:00Z')
  assert.deepEqual(
    sameDay.map((item) => item.id),
    [...sameDay.map((item) => item.id)].sort((a, b) => a.localeCompare(b)),
  )

  state.sortFilter = 'latest'
  await nextTick()
  assert.deepEqual(
    state.filteredCompetitions.map((item) => item.id),
    CATALOG.map((row) => row.id),
  )

  app.unmount()
})

test('Mock mode keeps filtering the fetched list locally and never re-requests on a keystroke', async () => {
  const { app, state } = await mountIndex('mock', 400)

  assert.equal(requests.length, 0)
  assert.equal(state.competitions.length, 2)
  const all = state.filteredCompetitions.length

  state.query = 'challenge'
  await nextTick()
  await settle(400)

  assert.equal(requests.length, 0)
  assert.equal(state.filteredCompetitions.length < all, true)
  assert.equal(
    state.filteredCompetitions.every((item) =>
      item.title.toLowerCase().includes('challenge'),
    ),
    true,
  )

  app.unmount()
})

test('the detail page drops the Resources tab in API mode and keeps it in Mock mode', async () => {
  setMode('api')
  const api = mount(detailPage)
  fireUniHook('onLoad', { id: 'competition-000' })
  await settle(60)

  assert.deepEqual(api.state.tabs, ['Overview', 'Discussion', 'Recruitment'])
  const apiTabs = findAll(api.root, (node) => hasClass(node, 'tabs__item'))
  assert.equal(apiTabs.length, 3)
  assert.equal(textOf(api.root).includes(t('compDetail.tabResources')), false)
  api.app.unmount()

  setMode('mock')
  const mock = mount(detailPage)
  fireUniHook('onLoad', { id: 'competition-demo-1' })
  await settle(900)

  assert.deepEqual(mock.state.tabs, ['Overview', 'Discussion', 'Resources', 'Recruitment'])
  const mockTabs = findAll(mock.root, (node) => hasClass(node, 'tabs__item'))
  assert.equal(mockTabs.length, 4)
  assert.equal(textOf(mock.root).includes(t('compDetail.tabResources')), true)
  mock.app.unmount()
})

test('a ?tab=Resources deep link is refused in API mode and falls back to the overview', async () => {
  setMode('api')
  const { app, state } = mount(detailPage)
  fireUniHook('onLoad', { id: 'competition-000', tab: 'Resources' })
  await settle(20)

  assert.equal(state.activeTab, 'Overview')
  assert.equal(state.tabs.includes('Resources'), false)
  app.unmount()
})

test('rejecting opens the optional-reason dialog, cancelling submits nothing', async () => {
  setMode('api')
  tokenStore.appTokenStore.set('token-b4')
  requests.length = 0
  const { app, state, root } = mount(reviewPage)
  fireUniHook('onLoad', { id: 'team-b4' })
  fireUniHook('onShow')
  await settle(20)

  assert.equal(state.queue.length, 1)
  const item = state.queue[0]

  state.process(item, 'reject')
  await nextTick()
  assert.equal(state.rejectTarget !== null, true)
  assert.equal(textOf(root).includes(t('captainReview.rejectReasonTitle')), true)
  assert.equal(
    requests.some((record) => record.method === 'POST'),
    false,
  )

  state.rejectReason = 'typed but cancelled'
  state.cancelReject()
  await nextTick()
  assert.equal(state.rejectTarget, null)
  assert.equal(state.rejectReason, '')
  assert.equal(
    requests.some((record) => record.method === 'POST'),
    false,
  )

  app.unmount()
})

test('a trimmed reason is sent with the rejection and a blank reason is omitted entirely', async () => {
  setMode('api')
  tokenStore.appTokenStore.set('token-b4')
  requests.length = 0
  const { app, state } = mount(reviewPage)
  fireUniHook('onLoad', { id: 'team-b4' })
  fireUniHook('onShow')
  await settle(20)
  const item = state.queue[0]

  state.process(item, 'reject')
  await nextTick()
  state.rejectReason = '   Team is already full   '
  await state.confirmReject()
  await settle(20)

  const withReason = requests.find((record) => record.method === 'POST')
  assert.deepEqual(withReason.data, {
    decision: 'Rejected',
    reason: 'Team is already full',
  })

  requests.length = 0
  state.process(item, 'reject')
  await nextTick()
  state.rejectReason = '   '
  await state.confirmReject()
  await settle(20)

  const blank = requests.find((record) => record.method === 'POST')
  assert.deepEqual(blank.data, { decision: 'Rejected' })
  assert.equal('reason' in blank.data, false)

  app.unmount()
})

test('approving still asks for confirmation and only submits when the captain confirms', async () => {
  setMode('api')
  tokenStore.appTokenStore.set('token-b4')
  requests.length = 0
  modals.length = 0
  const { app, state } = mount(reviewPage)
  fireUniHook('onLoad', { id: 'team-b4' })
  fireUniHook('onShow')
  await settle(20)
  const item = state.queue[0]

  state.process(item, 'approve')
  await nextTick()
  assert.equal(modals.length, 1)
  assert.equal(
    requests.some((record) => record.method === 'POST'),
    false,
  )

  modals[0].success({ confirm: false })
  await settle(20)
  assert.equal(
    requests.some((record) => record.method === 'POST'),
    false,
  )

  state.process(item, 'approve')
  await nextTick()
  modals[1].success({ confirm: true })
  await settle(20)
  const approved = requests.find((record) => record.method === 'POST')
  assert.deepEqual(approved.data, { decision: 'Approved' })

  app.unmount()
})

test('the discovery and review copy exists in both Chinese and English', () => {
  const keys = [
    'index.filterCategory',
    'index.filterDeadline',
    'index.filterSort',
    'index.sortNearest',
    'index.sortLatest',
    'index.filterReset',
    'compDetail.tabResources',
    'captainReview.rejectReasonTitle',
    'captainReview.rejectReasonPlaceholder',
    'captainReview.rejectReasonHint',
    'captainReview.rejectReasonConfirm',
    'captainReview.rejectReasonCancel',
  ]

  setLocale('en')
  const english = keys.map((key) => t(key))
  setLocale('zh-CN')
  const chinese = keys.map((key) => t(key))
  setLocale('en')

  assert.equal(english.every((value) => typeof value === 'string' && value.length > 0), true)
  assert.equal(chinese.every((value) => typeof value === 'string' && value.length > 0), true)
  assert.equal(
    keys.every((key, index) => english[index] !== chinese[index]),
    true,
  )
  assert.equal(chinese[0], '竞赛分类')
})
