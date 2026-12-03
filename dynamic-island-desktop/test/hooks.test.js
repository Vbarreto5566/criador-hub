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
