// Enforces the admin production bundle budget.
//
// The 500 kB ceiling belongs to B3 (feat/23-admin-skills-bundle), which introduced
// the explicit Element Plus registration and the vendor chunk split. Before B3 is
// integrated the admin build ships Element Plus in a single ~871 kB chunk, so
// enforcing the ceiling on an independent B5a branch would fail a build that is not
// supposed to meet it yet.
//
// Activation is declared, not inferred: the budget turns on once every path in
// `activatedBy` exists in the tree, which happens as part of merging B3. No manual
// flag has to be remembered, and the list is editable as B3's surface evolves.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const configPath = join(repoRoot, 'scripts', 'admin-bundle-budget.json')
const config = JSON.parse(readFileSync(configPath, 'utf8'))

const assetsDir = join(repoRoot, config.assetsDir)
if (!existsSync(assetsDir)) {
  console.error(`FAIL: ${config.assetsDir} does not exist; run \`pnpm build:admin\` first`)
  process.exit(1)
}

const chunks = readdirSync(assetsDir)
  .filter(name => name.endsWith('.js'))
  .map(name => ({ name, bytes: statSync(join(assetsDir, name)).size }))
  .sort((a, b) => b.bytes - a.bytes)

if (chunks.length === 0) {
  console.error(`FAIL: ${config.assetsDir} contains no JavaScript chunks`)
  process.exit(1)
}

const largest = chunks[0]
// Vite reports kilobytes as bytes / 1000, so the budget uses the same convention.
const kB = bytes => (bytes / 1000).toFixed(2)

console.log(`admin JS chunks    : ${chunks.length}`)
console.log(`largest JS chunk   : ${kB(largest.bytes)} kB  (${largest.name})`)

const missing = config.activatedBy.filter(path => !existsSync(join(repoRoot, path)))
const active = missing.length === 0

if (!active) {
  console.log(`bundle budget      : INACTIVE`)
  console.log(`  waiting for      : ${missing.join(', ')}`)
  console.log('  The 500 kB ceiling applies once B3 is integrated into this branch.')
  process.exit(0)
}

console.log(`bundle budget      : ACTIVE (max ${kB(config.maxChunkBytes)} kB)`)
if (largest.bytes > config.maxChunkBytes) {
  console.error(
    `FAIL: largest chunk is ${kB(largest.bytes)} kB, over the ${kB(config.maxChunkBytes)} kB budget`,
  )
  process.exit(1)
}

console.log(`RESULT: PASS (${kB(largest.bytes)} kB <= ${kB(config.maxChunkBytes)} kB)`)
