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


const HEADER = pathToFileURL(join(APP_DIR, 'src/components/CsHeader.vue')).href
const NOTIFICATIONS_PAGE = pathToFileURL(join(APP_DIR, 'src/pages/notifications/index.vue')).href
const UNREAD_STATE = pathToFileURL(join(APP_DIR, 'src/api/unread-state.ts')).href
const SESSION = pathToFileURL(join(APP_DIR, 'src/api/session.ts')).href
const TOKEN_STORE = pathToFileURL(join(APP_DIR, 'src/api/token-store.ts')).href
const I18N = pathToFileURL(join(APP_DIR, 'src/i18n/index.ts')).href

const headerComponent = (await import(HEADER)).default
const notificationsPage = (await import(NOTIFICATIONS_PAGE)).default
const session = await import(SESSION)
const tokenStore = await import(TOKEN_STORE)
/** The instance the header and the inbox page both read. */
const sharedUnread = await import(UNREAD_STATE)
const { t, setLocale } = await import(I18N)

const requests = []
const storage = new Map()
const navigation = []

/** What the fake inbox route answers with right now. */
let serverInbox = { items: [], unreadCount: 0 }
/** What `POST /notifications/read-all` answers with. */
let readAllAnswer = { updatedCount: 0, unreadCount: 0 }
/** Forces the next inbox or read-all request to fail. */
let failNext = null

const NOTIFICATION_ITEMS = [
  {
    id: 'notification-1',
    event: 'ApplicationApproved',
    message: 'Your application was approved.',
    isRead: false,
    target: { type: 'application', id: 'application-1' },
    createdAt: '2026-11-20T09:00:00Z',
  },
  {
    id: 'notification-2',
    event: 'MemberJoined',
    message: 'A member joined the team.',
    isRead: false,
    target: { type: 'team', id: 'team-1' },
    createdAt: '2026-11-21T09:00:00Z',
  },
  {
    id: 'notification-3',
    event: 'ModerationApproved',
    message: 'Your recruitment was approved.',
    isRead: true,
    target: { type: 'team', id: 'team-1' },
    createdAt: '2026-11-22T09:00:00Z',
  },
]

function respond(record) {
  const url = new URL(record.url)
  const path = url.pathname.replace('/api/v1', '')
  if (path === '/notifications' && record.method === 'GET') return serverInbox
  if (path === '/notifications/read-all' && record.method === 'POST') return readAllAnswer
  if (path === '/auth/me') return { id: 'user-b4', username: 'b4_student', role: 'Student' }
  const update = /^\/notifications\/([^/]+)\/update$/.exec(path)
  if (update && record.method === 'POST') {
    const item = NOTIFICATION_ITEMS.find((row) => row.id === decodeURIComponent(update[1]))
    return { ...item, isRead: record.data.isRead }
  }
  throw new Error(`unexpected request ${record.method} ${path}`)
}

globalThis.uni = {
  getStorageSync: (key) => storage.get(key),
  setStorageSync: (key, value) => storage.set(key, value),
  removeStorageSync: (key) => storage.delete(key),
  request(options) {
    const record = { url: options.url, method: options.method ?? 'GET', data: options.data }
    requests.push(record)
    Promise.resolve()
      .then(() => {
        if (failNext !== null) {
          const status = failNext
          failNext = null
          return { statusCode: status, data: { code: 'FAIL', message: 'no' }, header: {} }
        }
        return { statusCode: 200, data: respond(record), header: {} }
      })
      .then(
        (response) => options.success(response),
        (error) => options.fail(error),
      )
  },
  navigateTo: (options) => navigation.push(['navigateTo', options.url]),
  redirectTo: (options) => navigation.push(['redirectTo', options.url]),
  reLaunch: (options) => navigation.push(['reLaunch', options.url]),
  switchTab: (options) => navigation.push(['switchTab', options.url]),
  navigateBack: () => navigation.push(['navigateBack']),
  showModal: () => {},
  showToast: () => {},
  setNavigationBarTitle: () => {},
  addInterceptor: () => {},
}

function setMode(mode) {
  globalThis.__b4Config = {
    mode,
    baseUrl: 'http://127.0.0.1:8000/api/v1',
    timeout: 15000,
  }
}

setMode('api')

function inboxRequests() {
  return requests.filter((record) => record.url.includes('/notifications?'))
}

/** A private unread-state module, so module-level throttling cannot leak. */
let caseCounter = 0
async function freshUnreadState() {
  caseCounter += 1
  return import(`${UNREAD_STATE}?case=${caseCounter}`)
}

const realNow = Date.now
let clock = 1_000_000

test('setUnreadCount keeps only finite, positive whole numbers', async () => {
  const unread = await freshUnreadState()
  unread.setUnreadCount(7)
  assert.equal(unread.unreadCount.value, 7)
  unread.setUnreadCount(3.9)
  assert.equal(unread.unreadCount.value, 3)
  unread.setUnreadCount(-4)
  assert.equal(unread.unreadCount.value, 0)
  unread.setUnreadCount(Number.NaN)
  assert.equal(unread.unreadCount.value, 0)
})

test('a refresh reads the server count with a one-row page and stores it', async () => {
  const unread = await freshUnreadState()
  requests.length = 0
  tokenStore.appTokenStore.set('token-b4')
  serverInbox = { items: [], unreadCount: 12 }

  await unread.refreshUnreadCount()

  const [call] = inboxRequests()
  assert.equal(call.url.includes('offset=0'), true)
  assert.equal(call.url.includes('limit=1'), true)
  assert.equal(unread.unreadCount.value, 12)
})

test('routine refreshes are throttled to at least fifteen seconds apart', async () => {
  const unread = await freshUnreadState()
  requests.length = 0
  tokenStore.appTokenStore.set('token-b4')
  serverInbox = { items: [], unreadCount: 4 }
  clock = 1_000_000
  Date.now = () => clock

  await unread.refreshUnreadCount()
  clock += 14_000
  serverInbox = { items: [], unreadCount: 9 }
  await unread.refreshUnreadCount()
  assert.equal(inboxRequests().length, 1)
  assert.equal(unread.unreadCount.value, 4)

  clock += 1_100
  await unread.refreshUnreadCount()
  assert.equal(inboxRequests().length, 2)
  assert.equal(unread.unreadCount.value, 9)

  Date.now = realNow
})

test('a forced refresh bypasses the throttle', async () => {
  const unread = await freshUnreadState()
  requests.length = 0
  tokenStore.appTokenStore.set('token-b4')
  serverInbox = { items: [], unreadCount: 2 }
  clock = 2_000_000
  Date.now = () => clock

  await unread.refreshUnreadCount()
  serverInbox = { items: [], unreadCount: 5 }
  await unread.refreshUnreadCount({ force: true })

  assert.equal(inboxRequests().length, 2)
  assert.equal(unread.unreadCount.value, 5)
  Date.now = realNow
})

test('concurrent refreshes share one request', async () => {
  const unread = await freshUnreadState()
  requests.length = 0
  tokenStore.appTokenStore.set('token-b4')
  serverInbox = { items: [], unreadCount: 6 }

  await Promise.all([
    unread.refreshUnreadCount(),
    unread.refreshUnreadCount(),
    unread.refreshUnreadCount(),
  ])

  assert.equal(inboxRequests().length, 1)
  assert.equal(unread.unreadCount.value, 6)
})

test('a response issued for a session that has ended never restores its count', async () => {
  const unread = await freshUnreadState()
  requests.length = 0
  tokenStore.appTokenStore.set('token-b4')
  serverInbox = { items: [], unreadCount: 8 }

  // The answer is delayed until after the session is cleared.
  const original = globalThis.uni.request
  let release = null
  globalThis.uni.request = (options) => {
    requests.push({ url: options.url, method: options.method ?? 'GET' })
    release = () => options.success({ statusCode: 200, data: serverInbox, header: {} })
  }

  const inFlight = unread.refreshUnreadCount()
  unread.clearUnreadCount()
  release()
  await inFlight

  assert.equal(unread.unreadCount.value, 0)
  globalThis.uni.request = original
})

test('a 401 from the inbox drops the count and the stored token', async () => {
  const unread = await freshUnreadState()
  requests.length = 0
  tokenStore.appTokenStore.set('token-b4')
  unread.setUnreadCount(5)
  failNext = 401

  await unread.refreshUnreadCount({ force: true })

  assert.equal(unread.unreadCount.value, 0)
  assert.equal(tokenStore.appTokenStore.get(), null)
})

test('any other failure keeps the last known count instead of breaking the page', async () => {
  const unread = await freshUnreadState()
  requests.length = 0
  tokenStore.appTokenStore.set('token-b4')
  unread.setUnreadCount(3)
  failNext = 500

  await unread.refreshUnreadCount({ force: true })

  assert.equal(unread.unreadCount.value, 3)
})

test('an anonymous session never asks the server for a count', async () => {
  const unread = await freshUnreadState()
  requests.length = 0
  tokenStore.appTokenStore.clear()

  await unread.refreshUnreadCount({ force: true })

  assert.equal(inboxRequests().length, 0)
  assert.equal(unread.unreadCount.value, 0)
})

test('Mock mode has no notifications backend, so no request is made', async () => {
  const unread = await freshUnreadState()
  requests.length = 0
  tokenStore.appTokenStore.set('token-b4')
  setMode('mock')

  await unread.refreshUnreadCount({ force: true })

  assert.equal(inboxRequests().length, 0)
  setMode('api')
})

test('the header badge renders the server count and disappears at zero and when anonymous', async () => {
  session.clearSession()
  tokenStore.appTokenStore.set('token-b4')
  sharedUnread.clearUnreadCount()
  requests.length = 0
  serverInbox = { items: [], unreadCount: 0 }

  const anonymous = mount(headerComponent, { title: 'Competitions' })
  await settle(20)
  assert.equal(findAll(anonymous.root, (node) => hasClass(node, 'header__badge')).length, 0)
  anonymous.app.unmount()

  serverInbox = { items: [], unreadCount: 1 }
  session.applySessionUser({ id: 'user-b4', username: 'b4_student', role: 'Student' })
  await settle(20)

  const signedIn = mount(headerComponent, { title: 'Competitions' })
  await settle(20)
  const badge = findAll(signedIn.root, (node) => hasClass(node, 'header__badge'))
  assert.equal(badge.length, 1)
  assert.equal(textOf(badge[0]), '1')

  sharedUnread.setUnreadCount(99)
  await nextTick()
  assert.equal(textOf(findAll(signedIn.root, (node) => hasClass(node, 'header__badge'))[0]), '99')

  sharedUnread.setUnreadCount(100)
  await nextTick()
  assert.equal(textOf(findAll(signedIn.root, (node) => hasClass(node, 'header__badge'))[0]), '99+')

  sharedUnread.setUnreadCount(0)
  await nextTick()
  assert.equal(findAll(signedIn.root, (node) => hasClass(node, 'header__badge')).length, 0)

  signedIn.app.unmount()
})

test('the badge announces the unread count in both languages', async () => {
  session.clearSession()
  tokenStore.appTokenStore.set('token-b4')
  session.applySessionUser({ id: 'user-b4', username: 'b4_student', role: 'Student' })
  sharedUnread.setUnreadCount(3)
  serverInbox = { items: [], unreadCount: 3 }

  setLocale('en')
  const english = mount(headerComponent, { title: 'Competitions' })
  await settle(10)
  const englishLabel = findAll(english.root, (node) => hasClass(node, 'header__icon')).map(
    (node) => node.props['aria-label'],
  )
  assert.equal(englishLabel.includes('3 unread notifications'), true)
  english.app.unmount()

  setLocale('zh-CN')
  const chinese = mount(headerComponent, { title: 'Competitions' })
  await settle(10)
  const chineseLabel = findAll(chinese.root, (node) => hasClass(node, 'header__icon')).map(
    (node) => node.props['aria-label'],
  )
  assert.equal(chineseLabel.includes('3 条未读通知'), true)
  chinese.app.unmount()
  setLocale('en')
})

test('Mock mode keeps the prototype dot and never renders a numeric badge', async () => {
  setMode('mock')
  session.clearSession()
  sharedUnread.setUnreadCount(5)
  const mounted = mount(headerComponent, { title: 'Competitions' })
  await settle(10)

  assert.equal(findAll(mounted.root, (node) => hasClass(node, 'header__badge')).length, 0)
  assert.equal(findAll(mounted.root, (node) => hasClass(node, 'header__notification-dot')).length, 1)

  mounted.app.unmount()
  sharedUnread.setUnreadCount(0)
  setMode('api')
})

test('the inbox publishes its own count to the shared badge', async () => {
  session.clearSession()
  tokenStore.appTokenStore.set('token-b4')
  sharedUnread.clearUnreadCount()
  requests.length = 0
  serverInbox = { items: NOTIFICATION_ITEMS, unreadCount: 2 }

  const { app, state } = mount(notificationsPage)
  fireUniHook('onShow')
  await settle(30)

  assert.equal(state.items.length, 3)
  assert.equal(state.unreadCount, 2)
  assert.equal(sharedUnread.unreadCount.value, 2)

  app.unmount()
})

test('mark all as read reports both counts and clears the badge', async () => {
  session.clearSession()
  tokenStore.appTokenStore.set('token-b4')
  sharedUnread.clearUnreadCount()
  requests.length = 0
  serverInbox = { items: NOTIFICATION_ITEMS, unreadCount: 2 }

  const { app, state } = mount(notificationsPage)
  fireUniHook('onShow')
  await settle(30)

  readAllAnswer = { updatedCount: 2, unreadCount: 0 }
  await state.markAllRead()
  await settle(20)

  const posted = requests.find((record) => record.url.includes('/notifications/read-all'))
  assert.equal(posted.method, 'POST')
  assert.equal(state.items.every((item) => item.isRead), true)
  assert.equal(state.notice, t('notif.markedAllRead', { count: 2 }))
  assert.equal(state.unreadCount, 0)
  assert.equal(sharedUnread.unreadCount.value, 0)

  // Nothing unread is left, so a second tap must not issue a second request.
  const before = requests.length
  await state.markAllRead()
  assert.equal(requests.length, before)

  app.unmount()
})

test('a read-all answer that still reports unread items keeps the badge honest', async () => {
  session.clearSession()
  tokenStore.appTokenStore.set('token-b4')
  sharedUnread.clearUnreadCount()
  requests.length = 0
  serverInbox = { items: NOTIFICATION_ITEMS, unreadCount: 2 }

  const { app, state } = mount(notificationsPage)
  fireUniHook('onShow')
  await settle(30)

  readAllAnswer = { updatedCount: 2, unreadCount: 1 }
  await state.markAllRead()
  await settle(20)

  assert.equal(state.notice, t('notif.markedAllRead', { count: 2 }))
  assert.equal(state.unreadCount, 1)
  assert.equal(sharedUnread.unreadCount.value, 1)

  app.unmount()
})

test('a failed read-all leaves the list and the badge untouched', async () => {
  session.clearSession()
  tokenStore.appTokenStore.set('token-b4')
  sharedUnread.clearUnreadCount()
  requests.length = 0
  serverInbox = { items: NOTIFICATION_ITEMS, unreadCount: 2 }

  const { app, state } = mount(notificationsPage)
  fireUniHook('onShow')
  await settle(30)

  failNext = 500
  await state.markAllRead()
  await settle(20)

  assert.equal(state.items.filter((item) => !item.isRead).length, 2)
  assert.equal(state.errorMessage.length > 0, true)
  assert.equal(sharedUnread.unreadCount.value, 2)

  app.unmount()
})

test('marking one notification read keeps the header count consistent', async () => {
  session.clearSession()
  tokenStore.appTokenStore.set('token-b4')
  sharedUnread.clearUnreadCount()
  requests.length = 0
  serverInbox = { items: NOTIFICATION_ITEMS, unreadCount: 2 }

  const { app, state } = mount(notificationsPage)
  fireUniHook('onShow')
  await settle(30)

  await state.toggleRead(state.items[0])
  await settle(20)

  assert.equal(state.items[0].isRead, true)
  assert.equal(state.unreadCount, 1)
  assert.equal(sharedUnread.unreadCount.value, 1)

  await state.toggleRead(state.items[0])
  await settle(20)
  assert.equal(state.items[0].isRead, false)
  assert.equal(sharedUnread.unreadCount.value, 2)

  app.unmount()
})

test('signing out, an expired session and an account switch all drop the badge count', async () => {
  session.clearSession()
  tokenStore.appTokenStore.set('token-b4')
  sharedUnread.setUnreadCount(4)

  session.clearSession()
  assert.equal(sharedUnread.unreadCount.value, 0)
  assert.equal(tokenStore.appTokenStore.get(), null)

  session.applySessionUser({ id: 'user-b4', username: 'b4_student', role: 'Student' })
  sharedUnread.setUnreadCount(6)
  // The same account restored must not lose its count.
  session.applySessionUser({ id: 'user-b4', username: 'b4_student', role: 'Student' })
  assert.equal(sharedUnread.unreadCount.value, 6)

  // A different account ends the previous session's count.
  session.applySessionUser({ id: 'user-other', username: 'other', role: 'Student' })
  assert.equal(sharedUnread.unreadCount.value, 0)

  session.applySession({ accessToken: 'token-next', user: { id: 'user-next', username: 'next', role: 'Student' } })
  sharedUnread.setUnreadCount(3)
  session.applySession({ accessToken: 'token-third', user: { id: 'user-third', username: 'third', role: 'Student' } })
  assert.equal(sharedUnread.unreadCount.value, 0)
  assert.equal(tokenStore.appTokenStore.get(), 'token-third')

  session.clearSession()
})
