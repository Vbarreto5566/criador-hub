'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { contextTokens, gitInfo } = require('../src/info')

const tmp = name => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'island-')), name)
const line = usage => JSON.stringify({ type: 'assistant', message: { role: 'assistant', usage } })

test('contexto = input + cache lido + cache criado da última resposta', async () => {
  const f = tmp('t.jsonl')
  fs.writeFileSync(
    f,
    [line({ input_tokens: 10, cache_read_input_tokens: 100 }), '{"type":"user"}', line({ input_tokens: 5, cache_read_input_tokens: 40000, cache_creation_input_tokens: 1000 }), '{"type":"user"}'].join('\n')
  )
  assert.equal(await contextTokens(f), 41005)
})

test('arquivo ausente, vazio ou sem usage devolve null; transcript grande lê só o fim', async () => {
  assert.equal(await contextTokens('/nao/existe.jsonl'), null)
  assert.equal(await contextTokens(''), null)
  const f = tmp('t.jsonl')
  fs.writeFileSync(f, '{"type":"user"}\n')
  assert.equal(await contextTokens(f), null)

  const big = tmp('big.jsonl')
  const filler = `${JSON.stringify({ type: 'user', text: 'x'.repeat(1000) })}\n`.repeat(600) // ~600 KB > janela de 256 KB
  fs.writeFileSync(big, `${line({ input_tokens: 1 })}\n${filler}${line({ input_tokens: 77 })}\n`)
  assert.equal(await contextTokens(big), 77)
})

test('gitInfo fora de um repositório devolve valores neutros, sem lançar', async () => {
  assert.deepEqual(await gitInfo(os.tmpdir()), { branch: null, changed: 0 })
  assert.deepEqual(await gitInfo(''), { branch: null, changed: 0 })
})
