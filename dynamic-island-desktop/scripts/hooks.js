#!/usr/bin/env node
'use strict'

// Instala/remove os hooks do Claude Code que avisam a ilha. Só mexe nas entradas que ele mesmo criou
// (reconhecidas pelo caminho /claude-island/event) e nunca sobrescreve um settings.json inválido.

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const PORT = Number(process.env.CLAUDE_ISLAND_PORT) || 47821
// Marca das entradas da ilha. LEGACY_MARKER reconhece as da primeira versão (curl) para trocá-las.
const MARKER = '--claude-island'
const LEGACY_MARKER = '/claude-island/event'
const RELAY = path.resolve(__dirname, 'relay.js')

// `node "<relay>" --claude-island <porta>`: sem redirecionamento nem `||`, então roda igual em cmd,
// PowerShell e bash. Barras normais no caminho valem no Windows e evitam escapar `\` no JSON e no shell.
const buildCommand = (port = PORT, relay = RELAY) => `node "${relay.replace(/\\/g, '/')}" ${MARKER} ${port}`
const COMMAND = buildCommand()

// Só eventos estáveis: um nome desconhecido num settings.json pode invalidar o arquivo inteiro.
const EVENTS = [
  { name: 'SessionStart' },
  { name: 'UserPromptSubmit' },
  { name: 'PreToolUse', matcher: '*' },
  { name: 'PostToolUse', matcher: '*' },
  { name: 'Notification' },
  { name: 'Stop' },
  { name: 'SubagentStop' },
  { name: 'SessionEnd' },
]

const defaultFile = () =>
  path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'settings.json')

const isOurs = group =>
  Array.isArray(group?.hooks) && group.hooks.some(h => typeof h?.command === 'string' && (h.command.includes(MARKER) || h.command.includes(LEGACY_MARKER)))

const read = file => {
  if (!fs.existsSync(file)) return {}
  const text = fs.readFileSync(file, 'utf8')
  if (text.trim() === '') return {}
  try {
    const json = JSON.parse(text)
    if (json === null || typeof json !== 'object' || Array.isArray(json)) throw new Error('não é um objeto')
    return json
  } catch (err) {
    throw new Error(`${file} não é um JSON válido (${err.message}). Nada foi alterado.`)
  }
}

const write = (file, json) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.island-tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(json, null, 2)}\n`)
  fs.renameSync(tmp, file)
}

const stripOurs = settings => {
  let removed = 0
  const hooks = settings.hooks
  if (!hooks || typeof hooks !== 'object') return removed
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) continue
    const kept = groups.filter(g => !isOurs(g))
    removed += groups.length - kept.length
    if (kept.length) hooks[event] = kept
    else delete hooks[event]
  }
  if (Object.keys(hooks).length === 0) delete settings.hooks
  return removed
}

const install = file => {
  const settings = read(file)
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8').trim() !== '') {
    fs.copyFileSync(file, `${file}.island-backup-${Date.now()}`)
  }
  stripOurs(settings)
  settings.hooks = settings.hooks || {}
  for (const { name, matcher } of EVENTS) {
    const group = { ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command: COMMAND, timeout: 3 }] }
    settings.hooks[name] = [...(settings.hooks[name] || []), group]
  }
  write(file, settings)
  return `Hooks instalados em ${file} (${EVENTS.length} eventos, porta ${PORT}).`
}

const uninstall = file => {
  if (!fs.existsSync(file)) return `${file} não existe: nada a remover.`
  const settings = read(file)
  const removed = stripOurs(settings)
  if (removed > 0) write(file, settings)
  return removed > 0 ? `Removidas ${removed} entradas de hook de ${file}.` : 'Nenhuma entrada da ilha encontrada.'
}

const status = file => {
  const settings = read(file)
  const found = EVENTS.filter(e => (settings.hooks?.[e.name] || []).some(isOurs)).map(e => e.name)
  return found.length === EVENTS.length
    ? `Instalado (${found.length}/${EVENTS.length} eventos) em ${file}.`
    : found.length
      ? `Parcial: ${found.join(', ')}. Rode "install" de novo.`
      : `Não instalado em ${file}.`
}

module.exports = { install, uninstall, status, buildCommand, COMMAND, EVENTS, MARKER }

if (require.main === module) {
  const [cmd, ...rest] = process.argv.slice(2)
  const at = rest.indexOf('--file')
  const file = at >= 0 ? path.resolve(rest[at + 1]) : defaultFile()
  const actions = { install, uninstall, status }
  if (!actions[cmd]) {
    console.error('uso: node scripts/hooks.js <install|uninstall|status> [--file caminho/settings.json]')
    process.exit(2)
  }
  try {
    console.log(actions[cmd](file))
  } catch (err) {
    console.error(err.message)
    process.exit(1)
  }
}
