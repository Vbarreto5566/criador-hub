'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { install, uninstall, status, EVENTS, MARKER } = require('../scripts/hooks')

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'island-')), 'settings.json')

test('instala sem tocar no resto do arquivo e é idempotente', () => {
  const file = tmp()
  const mine = { type: 'command', command: 'echo meu-hook' }
  fs.writeFileSync(file, JSON.stringify({ model: 'x', hooks: { Stop: [{ hooks: [mine] }] } }))
  install(file)
  install(file)
  const s = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(s.model, 'x')
  assert.equal(s.hooks.Stop.length, 2, 'o hook do usuário + um da ilha, sem duplicar')
  assert.deepEqual(s.hooks.Stop[0].hooks[0], mine)
  for (const { name } of EVENTS) assert.equal(s.hooks[name].filter(g => g.hooks[0].command.includes(MARKER)).length, 1)
  assert.match(status(file), /Instalado/)
  assert.ok(fs.readdirSync(path.dirname(file)).some(f => f.includes('island-backup')), 'fez backup')
})

test('desinstala só as entradas da ilha', () => {
  const file = tmp()
  fs.writeFileSync(file, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo meu-hook' }] }] } }))
  install(file)
  uninstall(file)
  const s = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.deepEqual(s, { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo meu-hook' }] }] } })
  assert.match(status(file), /Não instalado/)
})

test('arquivo inexistente é criado; JSON inválido não é sobrescrito', () => {
  const file = tmp()
  install(file)
  assert.ok(JSON.parse(fs.readFileSync(file, 'utf8')).hooks.Stop)

  const bad = tmp()
  fs.writeFileSync(bad, '{ não é json')
  assert.throws(() => install(bad), /JSON válido/)
  assert.equal(fs.readFileSync(bad, 'utf8'), '{ não é json')
})

const { buildCommand } = require('../scripts/hooks')

test('o comando não usa sintaxe de shell e aceita caminhos do Windows com espaços', () => {
  const cmd = buildCommand(47821, 'C:\\Users\\Maria Silva\\Projetos\\dynamic-island-desktop\\scripts\\relay.js')
  assert.equal(cmd, 'node "C:/Users/Maria Silva/Projetos/dynamic-island-desktop/scripts/relay.js" --claude-island 47821')
  assert.doesNotMatch(cmd, /[|&<>\\]/, 'sem pipe, redirecionamento nem barra invertida: roda igual em cmd, PowerShell e bash')
})

test('troca as entradas curl da primeira versão em vez de duplicá-las', () => {
  const file = tmp()
  const legacy = { type: 'command', command: "curl -s -X POST --data-binary @- http://127.0.0.1:47821/claude-island/event >/dev/null 2>&1 || true" }
  fs.writeFileSync(file, JSON.stringify({ hooks: { Stop: [{ hooks: [legacy] }] } }))
  install(file)
  const stop = JSON.parse(fs.readFileSync(file, 'utf8')).hooks.Stop
  assert.equal(stop.length, 1)
  assert.match(stop[0].hooks[0].command, /^node /)
})
