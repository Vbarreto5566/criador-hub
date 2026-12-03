'use strict'

const $ = id => document.getElementById(id)
const island = $('island')
const row = $('row')
const detail = $('detail')

const H = 36.85
const INSET = 7.2
const DETAIL_ROW = 24
const MIN_OPEN_W = 380
const REST_AFTER_MS = 6000
const CALM_AFTER_MS = 20000

const NS = 'http://www.w3.org/2000/svg'
const GLYPHS = {
  working:
    '<svg viewBox="0 0 22 22"><circle cx="11" cy="11" r="9" fill="none" stroke="#0a84ff" stroke-opacity="0.25" stroke-width="3"/>' +
    '<path class="arc" d="M 11 2 A 9 9 0 0 1 20 11" fill="none" stroke="#0a84ff" stroke-width="3" stroke-linecap="round"/></svg>',
  done:
    '<svg viewBox="0 0 22 22"><circle cx="11" cy="11" r="11" fill="#ff9f0a"/>' +
    '<rect x="6.5" y="6" width="3" height="10" rx="1.2" fill="#000"/><rect x="12.5" y="6" width="3" height="10" rx="1.2" fill="#000"/></svg>',
  permission:
    '<svg viewBox="0 0 22 22"><circle cx="11" cy="11" r="11" fill="#ff453a"/>' +
    '<rect x="9.7" y="5" width="2.6" height="8" rx="1.3" fill="#000"/><circle cx="11" cy="16.4" r="1.6" fill="#000"/></svg>',
  idle:
    '<svg viewBox="0 0 22 22"><circle cx="11" cy="11" r="11" fill="#32d74b"/>' +
    '<path d="M 6.5 11.5 L 9.8 15 L 16 7.5" fill="none" stroke="#000" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
}

const clock = ms => {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`
}

const tokens = n => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`)

let view = { visible: false }
let open = false
let leaveTimer = 0
let sig = ''
let restSince = 0

const kind = v => (v.phase === 'waiting' ? `waiting-${v.waitKind || 'done'}` : v.phase)

const titleOf = (v, now) => {
  if (v.phase === 'waiting') {
    const t = clock(now - v.waitAt)
    if (v.waitKind === 'permission') return `Aprovação necessária · ${t}`
    if (v.waitKind === 'input') return `Responda ao Claude · ${t}`
    return `Aguardando você · ${t}`
  }
  if (v.phase === 'working') {
    const label = !v.tool ? 'Pensando…' : v.running > 1 ? `${v.tool} +${v.running - 1}` : v.tool
    return `${label} · ${clock(now - v.turnAt)}`
  }
  return 'Pronto'
}

const lineEl = (k, content) => {
  const d = document.createElement('div')
  d.className = 'line'
  const key = document.createElement('span')
  key.className = 'k'
  key.textContent = k
  d.append(key, ...(Array.isArray(content) ? content : [content]))
  return d
}
const bold = t => {
  const b = document.createElement('b')
  b.textContent = t
  return b
}
const txt = t => document.createTextNode(t)

const buildDetail = v => {
  const lines = []
  lines.push(lineEl('Pasta', bold(v.dir)))
  lines.push(lineEl('Branch', [bold(v.branch || 'sem git'), ...(v.changed ? [txt(` · ${v.changed} alterados`)] : [])]))

  const pct = v.ctxTokens && v.ctxWindow ? Math.min(100, Math.round((v.ctxTokens / v.ctxWindow) * 100)) : null
  const bar = document.createElement('div')
  bar.className = `bar ${pct === null ? 'unknown' : pct >= 90 ? 'crit' : pct >= 75 ? 'warn' : ''}`
  const fill = document.createElement('i')
  fill.style.width = `${pct ?? 0}%`
  bar.append(fill)
  lines.push(lineEl('Contexto', [bar, txt(pct === null ? '—' : `${tokens(v.ctxTokens)} · ${pct}%`)]))

  lines.push(lineEl('Agentes', bold(v.agents ? `${v.agents} rodando` : 'nenhum')))
  if (v.others > 0) {
    lines.push(lineEl('Outras', bold(`${v.others} ${v.others === 1 ? 'sessão' : 'sessões'}${v.othersWaiting ? ` · ${v.othersWaiting} aguardando` : ''}`)))
  }
  return lines
}

const size = () => {
  const compactW = Math.ceil(row.offsetWidth)
  if (!view.visible) return { w: compactW, h: H }
  if (open) {
    const rows = detail.children.length
    return { w: Math.max(compactW, MIN_OPEN_W), h: H + rows * DETAIL_ROW + 16 }
  }
  return { w: compactW, h: H }
}

const apply = () => {
  const { w, h } = size()
  island.style.width = `${w}px`
  island.style.height = `${h}px`
  island.classList.toggle('open', open)
}

const render = (animatePop = false) => {
  const now = Date.now()
  const v = view
  if (!v.visible) {
    // Escondida com o ponteiro em cima não gera mouseleave: soltar a captura de cliques aqui.
    clearTimeout(leaveTimer)
    if (open) window.claudeIsland?.hover(false)
    open = false
    island.className = 'hidden'
    return
  }
  island.classList.remove('hidden')

  const k = kind(v)
  const isWaiting = v.phase === 'waiting'
  const calm = isWaiting && v.waitKind === 'done' && now - v.waitAt > CALM_AFTER_MS
  const rest = v.phase === 'idle' && !open && restSince && now - restSince > REST_AFTER_MS

  island.className = [
    v.phase,
    isWaiting && v.waitKind === 'permission' ? 'permission' : '',
    isWaiting && !calm ? 'pulse' : '',
    calm ? 'calm' : '',
    rest ? 'rest' : '',
    open ? 'open' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const glyphKey = isWaiting ? (v.waitKind === 'permission' ? 'permission' : 'done') : v.phase
  const g = $('glyph')
  if (g.dataset.k !== glyphKey) {
    g.dataset.k = glyphKey
    g.innerHTML = GLYPHS[glyphKey] || GLYPHS.idle
  }

  $('title').textContent = titleOf(v, now)
  $('stats').textContent = `${v.tools} calls · ${clock(now - v.startedAt)}`
  const badge = $('badge')
  badge.classList.toggle('on', v.others > 0)
  badge.textContent = v.others > 0 ? `+${v.others}` : ''

  const newSig = `${k}|${v.id}|${v.branch}|${v.changed}|${v.ctxTokens}|${v.agents}|${v.others}`
  if (newSig !== sig) {
    sig = newSig
    detail.replaceChildren(...buildDetail(v))
  }

  apply()
  if (animatePop) {
    island.classList.remove('pop')
    void island.offsetWidth
    island.classList.add('pop')
  }
}

const setView = next => {
  const prev = view
  view = next
  if (next.visible && next.phase === 'idle' && (!prev.visible || prev.phase !== 'idle')) restSince = Date.now()
  const enteredWaiting = next.visible && next.phase === 'waiting' && !(prev.visible && prev.phase === 'waiting' && prev.waitAt === next.waitAt)
  render(enteredWaiting)
}

island.addEventListener('mouseenter', () => {
  clearTimeout(leaveTimer)
  if (open) return
  open = true
  window.claudeIsland?.hover(true)
  render()
})
island.addEventListener('mouseleave', () => {
  clearTimeout(leaveTimer)
  leaveTimer = setTimeout(() => {
    open = false
    window.claudeIsland?.hover(false)
    render()
  }, 140)
})

setInterval(() => view.visible && render(), 1000)

const q = new URLSearchParams(location.search)
if (q.has('top')) document.documentElement.style.setProperty('--top', `${Number(q.get('top')) || 0}px`)

window.__setView = setView // usado pelos testes visuais
window.__setOpen = v => {
  open = v
  render()
}
if (window.claudeIsland) window.claudeIsland.onView(setView)
