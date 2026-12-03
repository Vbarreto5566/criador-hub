#!/usr/bin/env node
'use strict'

// Chamado pelos hooks do Claude Code: repassa o JSON do evento (stdin) para a ilha.
// Em Node de propósito: nada de redirecionamento nem `|| true`, que mudam entre cmd, PowerShell e bash.
// Nunca falha e nunca demora: um hook lento ou com erro atrapalharia o próprio Claude Code.

const http = require('node:http')

const port = Number(process.argv[3]) || Number(process.env.CLAUDE_ISLAND_PORT) || 47821
const TIMEOUT_MS = 1500
let sent = false

const done = () => process.exit(0)
setTimeout(done, TIMEOUT_MS + 300).unref()

const chunks = []
process.stdin.on('data', c => chunks.push(c))
process.stdin.on('error', done)
process.stdin.on('end', () => {
  if (sent) return
  sent = true
  const body = Buffer.concat(chunks)
  if (body.length === 0) return done()
  const req = http.request(
    {
      host: '127.0.0.1',
      port,
      path: '/claude-island/event',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': body.length },
      timeout: TIMEOUT_MS,
    },
    res => {
      res.resume()
      res.on('end', done)
    }
  )
  req.on('timeout', () => req.destroy())
  req.on('error', done) // ilha fechada: silêncio
  req.end(body)
})
