'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const path = require('node:path')
const { spawn } = require('node:child_process')

const RELAY = path.join(__dirname, '..', 'scripts', 'relay.js')

const runRelay = (port, stdin) =>
  new Promise(resolve => {
    const t0 = Date.now()
    const child = spawn(process.execPath, [RELAY, '--claude-island', String(port)], { stdio: ['pipe', 'ignore', 'ignore'] })
    child.on('exit', code => resolve({ code, ms: Date.now() - t0 }))
    child.stdin.end(stdin)
  })

test('entrega o JSON do hook à ilha e sai com 0', async () => {
  let got = null
  const server = http.createServer((req, res) => {
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => {
      got = { method: req.method, url: req.url, body: Buffer.concat(chunks).toString() }
      res.writeHead(204).end()
    })
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const event = { hook_event_name: 'PreToolUse', tool_name: 'Bash', cwd: 'C:\\proj' }
  const { code } = await runRelay(server.address().port, JSON.stringify(event))
  server.close()
  assert.equal(code, 0)
  assert.equal(got.method, 'POST')
  assert.equal(got.url, '/claude-island/event')
  assert.deepEqual(JSON.parse(got.body), event)
})

test('ilha fechada ou stdin vazio: sai com 0, sem erro e sem demora', async () => {
  const closed = await runRelay(1, '{"hook_event_name":"Stop"}') // porta 1: ninguém escutando
  assert.equal(closed.code, 0)
  assert.ok(closed.ms < 2500, `demorou ${closed.ms}ms`)
  const empty = await runRelay(1, '')
  assert.equal(empty.code, 0)
})
