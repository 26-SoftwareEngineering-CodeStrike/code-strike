import assert from 'node:assert/strict'
import test from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { registerElementPlus } from '../src/element-plus-registration.ts'

const srcRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../src')

function vueSources(dir = srcRoot) {
  const found = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) found.push(...vueSources(path))
    else if (entry.name.endsWith('.vue')) found.push(path)
  }
  return found
}

function scriptBlocks(source) {
  return [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1])
}

// Everything outside the script blocks, with comments removed, is what Vue compiles
// as template markup.
function markup(source) {
  return source
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
}

function toPascalCase(tag) {
  return tag.split('-').map(part => part[0].toUpperCase() + part.slice(1)).join('')
}

function usedTags(source) {
  return new Set([...markup(source).matchAll(/<(el-[a-z0-9-]+)/g)].map(match => match[1]))
}

function usedDirectives(source) {
  return new Set([...markup(source).matchAll(/\sv-(loading)\b/g)].map(match => match[1]))
}

// Components a single file pulls in for itself, which resolve in `<script setup>`
// without any global registration.
function localElementPlusImports(source) {
  const names = new Set()
  for (const block of scriptBlocks(source)) {
    for (const match of block.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]element-plus['"]/g)) {
      for (const part of match[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/).pop()
        if (name) names.add(name)
      }
    }
  }
  return names
}

// Drive the real registration function against a recording host, so the assertions
// describe what the app actually registers rather than what a source file says.
function captureRegistration() {
  const components = new Map()
  const plugins = []
  const host = {
    component(name, component) {
      assert.equal(typeof name, 'string', 'every registered component must carry a name')
      components.set(name, component)
      return host
    },
    use(plugin) {
      plugins.push(plugin)
      return host
    },
  }
  registerElementPlus(host)
  return { components, plugins }
}

const sources = vueSources().map(path => ({
  path: relative(srcRoot, path).replaceAll('\\', '/'),
  source: readFileSync(path, 'utf8'),
}))

test('every Element Plus tag in a template resolves to a registration or a local import', () => {
  const { components } = captureRegistration()
  const unresolved = []

  for (const { path, source } of sources) {
    const local = localElementPlusImports(source)
    for (const tag of usedTags(source)) {
      const pascal = toPascalCase(tag)
      if (!components.has(pascal) && !local.has(pascal)) {
        unresolved.push(`${path} uses <${tag}> (${pascal})`)
      }
    }
  }

  assert.deepEqual(
    unresolved,
    [],
    'these tags would render as unknown elements instead of Element Plus components',
  )
})

test('every Element Plus directive in a template resolves to an installed plugin', async () => {
  const elementPlus = await import('element-plus')
  const { plugins } = captureRegistration()

  // Element Plus ships directive plugins as `{ install, directive, service }`, so the
  // mapping from `v-loading` to `ElLoading` is read off the package rather than
  // assumed from the export name.
  const providers = new Map()
  for (const [exportName, exported] of Object.entries(elementPlus)) {
    if (exported && typeof exported === 'object'
      && typeof exported.install === 'function' && 'directive' in exported) {
      providers.set(exportName.replace(/^El/, '').toLowerCase(), exported)
    }
  }

  const unresolved = []
  for (const { path, source } of sources) {
    for (const directive of usedDirectives(source)) {
      const provider = providers.get(directive)
      if (!provider || !plugins.includes(provider)) {
        unresolved.push(`${path} uses v-${directive}`)
      }
    }
  }

  assert.deepEqual(
    unresolved,
    [],
    'these directives would be silently ignored instead of binding',
  )
})

test('the registered set is non-empty and every entry is a real Element Plus component', async () => {
  const elementPlus = await import('element-plus')
  const { components } = captureRegistration()

  assert.ok(components.size > 0, 'registration produced no components at all')

  const foreign = []
  for (const [name, component] of components) {
    if (elementPlus[name] !== component) foreign.push(name)
  }

  assert.deepEqual(foreign, [], 'these registrations do not come from element-plus')
})

test('no Element Plus component is registered that no screen uses', () => {
  const { components } = captureRegistration()

  const used = new Set()
  for (const { source } of sources) {
    for (const tag of usedTags(source)) used.add(toPascalCase(tag))
  }

  const unused = [...components.keys()].filter(name => !used.has(name)).sort()
  assert.deepEqual(
    unused,
    [],
    'these registrations only add weight to the shared element-plus vendor chunk',
  )
})
