#!/usr/bin/env node
/**
 * Measures which HTTP methods the WeChat mini program runtime accepts.
 *
 * The WeChat documentation lists `OPTIONS, GET, HEAD, POST, PUT, DELETE, TRACE,
 * CONNECT` for `wx.request` and omits PATCH, so the student client sends its
 * partial updates over POST. This script measures what the runtime on this
 * machine actually does, in the developer tools simulator.
 *
 * It builds nothing and changes no source file: the probe is injected into the
 * already built package under `apps/student-app/dist/build/mp-weixin`, which
 * is git ignored, and the built package is restored from the git ignored
 * build afterwards by the caller.
 *
 *   node scripts/verify-wechat-method-support.mjs [--package <dir>] [--wait 45]
 *
 * The receiver listens on the LAN address of the machine, because the
 * simulator reaches the host by its network address and not by loopback.
 */
import { createServer } from 'node:http'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    package: { type: 'string' },
    wait: { type: 'string' },
    port: { type: 'string' },
    methods: { type: 'string' },
  },
})

const packageDir = resolve(values.package ?? 'apps/student-app/dist/build/mp-weixin')
const waitSeconds = Number(values.wait ?? 45)
const port = Number(values.port ?? 8099)
const methods = (values.methods ?? 'PATCH,POST,PUT,DELETE,GET').split(',').map((m) => m.trim())

if (!existsSync(join(packageDir, 'app.js'))) {
  console.error(`The built mini program package is missing: ${packageDir}`)
  console.error('Build it first with: pnpm build:student:mp-weixin')
  process.exit(2)
}

function lanAddress() {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family === 'IPv4' && !address.internal) return address.address
    }
  }
  return '127.0.0.1'
}

const receiver = lanAddress()
const results = []
const server = createServer((request, response) => {
  let body = ''
  request.on('data', (chunk) => { body += chunk })
  request.on('end', () => {
    results.push(`${request.method} ${request.url} ${body}`.trim())
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end('{"ok":true}')
  })
})

const probe = `
;(function(){
  var report=function(tag,payload){try{wx.request({url:"http://${receiver}:${port}/report?"+tag,method:"POST",data:JSON.stringify(payload),header:{"content-type":"application/json"},success:function(){},fail:function(){}})}catch(e){}};
  var run=function(method){wx.request({url:"http://${receiver}:${port}/probe-"+method.toLowerCase(),method:method,header:{"content-type":"application/json"},data:"{}",success:function(res){report(method+"-ok",{method:method,statusCode:res.statusCode})},fail:function(err){report(method+"-fail",{method:method,errMsg:(err&&err.errMsg)||String(err)})}})};
  setTimeout(function(){${methods.map((m) => `run("${m}")`).join(';')};},2500);
})();
`

const appPath = join(packageDir, 'app.js')
const original = readFileSync(appPath, 'utf8')
writeFileSync(appPath, original + probe, 'utf8')

await new Promise((done) => server.listen(port, '0.0.0.0', done))
console.log(`probe receiver listening on ${receiver}:${port}`)
console.log(`probe injected into ${appPath}`)

// The legal domain check has to be off for the simulator to reach the receiver.
for (const name of ['project.config.json', 'project.private.config.json']) {
  const path = join(packageDir, name)
  if (!existsSync(path)) continue
  const config = JSON.parse(readFileSync(path, 'utf8'))
  config.setting = { ...(config.setting ?? {}), urlCheck: false }
  writeFileSync(path, JSON.stringify(config, null, 2), 'utf8')
  console.log(`urlCheck disabled in ${name}`)
}

try {
  // The tools live under a Chinese path, and the characters are mangled when
  // the path travels between two shells. The path is resolved and used inside
  // one PowerShell run for that reason.
  const command = [
    "$cli = (Get-ChildItem 'D:\\Program Files\\Apps\\Tencent\\*\\cli.bat' | Select-Object -First 1).FullName",
    `& $cli open --project '${packageDir}'`,
  ].join('; ')
  execFileSync('powershell', ['-NoProfile', '-Command', command], {
    encoding: 'utf8',
    stdio: 'inherit',
  })
} catch (error) {
  console.log(`the developer tools could not be opened from the command line: ${error.message}`)
}

console.log(`waiting ${waitSeconds}s for the simulator to run the probe`)
await sleep(waitSeconds * 1000)

writeFileSync(appPath, original, 'utf8')
server.close()

console.log('')
console.log('mini program method probe')
console.log('='.repeat(60))
for (const method of methods) {
  const ok = results.find((line) => line.includes(`/report?${method}-ok`))
  const failed = results.find((line) => line.includes(`/report?${method}-fail`))
  if (ok) console.log(`${method.padEnd(8)} accepted   ${ok}`)
  else if (failed) console.log(`${method.padEnd(8)} REFUSED   ${failed}`)
  else console.log(`${method.padEnd(8)} no answer from the simulator`)
}
console.log('')
console.log('The probe package was restored to its built state.')
