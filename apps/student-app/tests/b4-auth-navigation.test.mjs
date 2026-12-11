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


const LOGIN_PAGE = pathToFileURL(join(APP_DIR, 'src/pages/auth/login.vue')).href
const SESSION = pathToFileURL(join(APP_DIR, 'src/api/session.ts')).href
const TOKEN_STORE = pathToFileURL(join(APP_DIR, 'src/api/token-store.ts')).href
const UNREAD_STATE = pathToFileURL(join(APP_DIR, 'src/api/unread-state.ts')).href
const I18N = pathToFileURL(join(APP_DIR, 'src/i18n/index.ts')).href

const loginModule = await import(LOGIN_PAGE)
const loginPage = loginModule.default
const session = await import(SESSION)
const tokenStore = await import(TOKEN_STORE)
const unread = await import(UNREAD_STATE)
const { t, setLocale } = await import(I18N)

const requests = []
const navigation = []
const storage = new Map()
let currentPages = []

globalThis.uni = {
  getStorageSync: (key) => storage.get(key),
  setStorageSync: (key, value) => storage.set(key, value),
  removeStorageSync: (key) => storage.delete(key),
  request(options) {
    requests.push({ url: options.url, method: options.method ?? 'GET', data: options.data })
    Promise.resolve().then(() => {
      if (options.url.includes('/auth/login')) {
        options.success({
          statusCode: 200,
          header: {},
          data: {
            accessToken: 'token-signed-in',
            user: { id: 'user-b4', username: 'b4_student', role: 'Student' },
          },
        })
        return
      }
      options.success({ statusCode: 200, header: {}, data: {} })
    })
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

globalThis.getCurrentPages = () => currentPages

globalThis.__b4Config = {
  mode: 'api',
  baseUrl: 'http://127.0.0.1:8000/api/v1',
  timeout: 15000,
}

test('an allowlisted route with a safe query is accepted and rebuilt', () => {
  assert.equal(
    loginModule.resolveSafeRedirect('/pages/teams/index?tab=mine'),
    '/pages/teams/index?tab=mine',
  )
  assert.equal(loginModule.resolveSafeRedirect('/pages/notifications/index'), '/pages/notifications/index')
  assert.equal(loginModule.resolveSafeRedirect('  /pages/teams/index  '), '/pages/teams/index')
  assert.equal(loginModule.resolveSafeRedirect('/pages/community/post?id=abc-1&version=public'), '/pages/community/post?id=abc-1&version=public')
})

test('every unsafe redirect shape is refused', () => {
  const refused = [
    'https://evil.example.com/steal',
    'http://evil.example.com',
    '//evil.example.com/steal',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    '/pages/../../etc/passwd',
    '/pages/%2e%2e/%2e%2e/etc/passwd',
    '/pages/%252e%252e/etc',
    '/pages\\..\\..\\windows',
    '/pages/index/index\nSet-Cookie: x=1',
    '/pages/index/index ',
    '/pages/does-not-exist',
    '/pages/auth/login',
    'pages/teams/index',
    '/pages/teams/index?next=https://evil.example.com',
    '/pages/teams/index?a=1&&b=2',
    '/pages/teams/index?key=value with space',
    '/pages/teams/index?../../x=1',
    `/pages/teams/index?x=${'a'.repeat(200)}`,
    `/pages/teams/index${'a'.repeat(600)}`,
    '',
    '   ',
    null,
    undefined,
    42,
    {},
  ]

  for (const candidate of refused) {
    assert.equal(
      loginModule.resolveSafeRedirect(candidate),
      null,
      `expected ${JSON.stringify(candidate)} to be refused`,
    )
  }
})

test('a validated redirect navigates, and a refused one reports failure without navigating', () => {
  navigation.length = 0
  assert.equal(loginModule.navigateToSafeRedirect('/pages/teams/index?tab=mine'), true)
  assert.deepEqual(navigation, [['reLaunch', '/pages/teams/index?tab=mine']])

  navigation.length = 0
  assert.equal(loginModule.navigateToSafeRedirect('/pages/teams/index?tab=mine&x=1'), true)
  assert.equal(navigation.length, 1)

  navigation.length = 0
  assert.equal(loginModule.navigateToSafeRedirect('https://evil.example.com'), false)
  assert.equal(navigation.length, 0)
})

test('a destination is always reached with reLaunch because pages.json registers no tab bar', () => {
  navigation.length = 0
  assert.equal(loginModule.navigateToSafeRedirect('/pages/index/index'), true)
  assert.deepEqual(navigation, [['reLaunch', '/pages/index/index']])

  navigation.length = 0
  assert.equal(loginModule.navigateToSafeRedirect('/pages/index/index?x=1'), true)
  assert.deepEqual(navigation, [['reLaunch', '/pages/index/index?x=1']])
})

test('the sign-in link carries a validated destination and never an unsafe one', () => {
  assert.equal(
    loginModule.buildSignInUrl('/pages/teams/index?tab=mine'),
    '/pages/auth/login?redirect=%2Fpages%2Fteams%2Findex%3Ftab%3Dmine',
  )
  assert.equal(loginModule.buildSignInUrl('https://evil.example.com'), '/pages/auth/login')
  assert.equal(loginModule.buildSignInUrl('/pages/auth/login'), '/pages/auth/login')
})

test('?back=1 returns to the previous page and falls back to the profile when there is none', async () => {
  currentPages = [{ route: 'pages/teams/index' }, { route: 'pages/auth/login' }]
  navigation.length = 0
  const stacked = mount(loginPage)
  fireUniHook('onLoad', { back: '1' })
  await nextTick()

  assert.equal(stacked.state.backRequested, true)
  assert.equal(stacked.state.hasDestination, true)
  stacked.state.openProfile()
  assert.deepEqual(navigation, [['navigateBack']])
  stacked.app.unmount()

  currentPages = [{ route: 'pages/auth/login' }]
  navigation.length = 0
  const single = mount(loginPage)
  fireUniHook('onLoad', { back: '1' })
  await nextTick()
  single.state.openProfile()
  assert.deepEqual(navigation, [['reLaunch', '/pages/profile/index']])
  single.app.unmount()
})

test('an unsafe ?redirect= is ignored and the student lands on the profile', async () => {
  currentPages = [{ route: 'pages/auth/login' }]
  navigation.length = 0
  const mounted = mount(loginPage)
  fireUniHook('onLoad', { redirect: 'https://evil.example.com/steal' })
  await nextTick()

  assert.equal(mounted.state.hasDestination, false)
  mounted.state.openProfile()
  assert.deepEqual(navigation, [['reLaunch', '/pages/profile/index']])
  mounted.app.unmount()
})

test('a safe ?redirect= is followed after signing in', async () => {
  currentPages = [{ route: 'pages/auth/login' }]
  navigation.length = 0
  requests.length = 0
  const mounted = mount(loginPage)
  fireUniHook('onLoad', { redirect: '/pages/teams/index?tab=mine' })
  await nextTick()

  mounted.state.username = 'b4_student'
  mounted.state.password = 'secret'
  await mounted.state.signIn()
  await settle(20)

  assert.equal(requests.some((record) => record.url.includes('/auth/login')), true)
  assert.deepEqual(navigation, [['reLaunch', '/pages/teams/index?tab=mine']])
  assert.equal(mounted.state.password, '')
  mounted.app.unmount()
})

test('signing out clears the session, the token and the unread count', async () => {
  session.applySession({
    accessToken: 'token-b4',
    user: { id: 'user-b4', username: 'b4_student', role: 'Student' },
  })
  unread.setUnreadCount(5)
  assert.equal(tokenStore.appTokenStore.get(), 'token-b4')

  session.clearSession()

  assert.equal(unread.unreadCount.value, 0)
  assert.equal(tokenStore.appTokenStore.get(), null)
  assert.equal(session.isAuthenticated(), false)
  assert.equal(session.sessionUser.value, null)
})

test('an account switch drops the previous unread count and keeps the new token', async () => {
  session.clearSession()
  session.applySession({
    accessToken: 'token-one',
    user: { id: 'user-one', username: 'one', role: 'Student' },
  })
  unread.setUnreadCount(4)

  session.applySessionUser({ id: 'user-two', username: 'two', role: 'Student' })
  assert.equal(unread.unreadCount.value, 0)

  session.applySession({
    accessToken: 'token-two',
    user: { id: 'user-two', username: 'two', role: 'Student' },
  })
  assert.equal(tokenStore.appTokenStore.get(), 'token-two')
  assert.equal(session.sessionUser.value.id, 'user-two')

  session.clearSession()
})

test('the sign-in and notification copy exists in both Chinese and English', () => {
  const keys = [
    'login.continue',
    'login.openProfile',
    'login.alreadyTitle',
    'header.unreadAria',
    'header.noUnreadAria',
    'notif.markAllRead',
    'notif.markedAllRead',
    'notif.markedRead',
    'notif.markedUnread',
  ]

  setLocale('en')
  const english = keys.map((key) => t(key, { count: 2 }))
  setLocale('zh-CN')
  const chinese = keys.map((key) => t(key, { count: 2 }))
  setLocale('en')

  assert.equal(english.every((value) => value.length > 0), true)
  assert.equal(chinese.every((value) => value.length > 0), true)
  assert.equal(keys.every((key, index) => english[index] !== chinese[index]), true)
  assert.equal(english[5], 'Mark all as read')
  assert.equal(chinese[5], '全部标为已读')
})
