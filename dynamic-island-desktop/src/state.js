'use strict'

// Estado das sessões do Claude Code, alimentado pelos hooks. Puro: sem I/O, testável com node:test.
// Cada evento é o JSON que o Claude Code entrega ao hook (hook_event_name, session_id, cwd, tool_name...).

const AGENT_TOOLS = new Set(['Agent', 'Task'])
const STALE_WORKING_MS = 15 * 60_000 // uma sessão "trabalhando" sem nenhum evento por tanto tempo morreu
const STALE_IDLE_MS = 6 * 60 * 60_000

const str = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '')

const createStore = () => {
  const sessions = new Map()

  const touch = (id, e, now) => {
    let s = sessions.get(id)
    if (!s) {
      s = {
        id,
        cwd: '',
        transcript: '',
        startedAt: now,
        phase: 'idle',
        waitKind: null,
        waitMessage: '',
        turnAt: 0,
        waitAt: 0,
        tools: 0,
        running: [],
        agents: 0,
        lastEventAt: now,
      }
      sessions.set(id, s)
    }
    if (e.cwd) s.cwd = str(e.cwd, 1000)
    if (e.transcript_path) s.transcript = str(e.transcript_path, 1000)
    s.lastEventAt = now
    return s
  }

  const shortTool = name => {
    const n = name.startsWith('mcp__') ? name.split('__').pop() || name : name
    return n.length > 22 ? `${n.slice(0, 21)}…` : n
  }

  const apply = (e, now = Date.now()) => {
    if (!e || typeof e !== 'object') return false
    const event = str(e.hook_event_name, 40)
    const id = str(e.session_id, 100) || 'default'

    if (event === 'SessionEnd') return sessions.delete(id)

    const s = touch(id, e, now)

    switch (event) {
      case 'SessionStart':
        s.phase = 'idle'
        s.waitKind = null
        break
      case 'UserPromptSubmit':
        s.phase = 'working'
        s.waitKind = null
        s.waitMessage = ''
        s.turnAt = now
        s.tools = 0
        s.running = []
        s.agents = 0
        break
      case 'PreToolUse': {
        const tool = str(e.tool_name, 120) || 'tool'
        s.phase = 'working'
        s.waitKind = null
        s.tools += 1
        s.running.push({ id: str(e.tool_use_id, 80), name: shortTool(tool), raw: tool })
        if (AGENT_TOOLS.has(tool)) s.agents += 1
        break
      }
      case 'PostToolUse':
      case 'PostToolUseFailure': {
        const tool = str(e.tool_name, 120)
        const useId = str(e.tool_use_id, 80)
        let at = useId ? s.running.findIndex(r => r.id === useId) : -1
        if (at < 0 && tool) at = s.running.findIndex(r => r.raw === tool)
        if (at >= 0) s.running.splice(at, 1)
        if (AGENT_TOOLS.has(tool)) s.agents = Math.max(0, s.agents - 1)
        // A permissão foi concedida: a ferramenta rodou, a sessão voltou a trabalhar.
        if (s.phase === 'waiting') {
          s.phase = 'working'
          s.waitKind = null
        }
        break
      }
      case 'SubagentStop':
        s.agents = Math.max(0, s.agents - 1)
        break
      case 'Notification': {
        const type = str(e.notification_type, 60)
        const message = str(e.message, 300)
        const isPermission = type === 'permission_prompt' || /permission|permiss/i.test(message)
        s.phase = 'waiting'
        s.waitKind = isPermission ? 'permission' : 'input'
        s.waitMessage = message
        s.waitAt = now
        break
      }
      case 'Stop':
        s.phase = 'waiting'
        s.waitKind = 'done'
        s.waitMessage = ''
        s.waitAt = now
        s.running = []
        break
      default:
        break
    }
    return true
  }

  const sweep = (now = Date.now()) => {
    for (const [id, s] of sessions) {
      const age = now - s.lastEventAt
      if (s.phase === 'working' && age > STALE_WORKING_MS) {
        s.phase = 'idle'
        s.running = []
      }
      if (s.phase !== 'working' && age > STALE_IDLE_MS) sessions.delete(id)
    }
  }

  const RANK = { permission: 4, input: 3, done: 2 }
  const score = s =>
    s.phase === 'waiting' ? (RANK[s.waitKind] ?? 2) * 10 : s.phase === 'working' ? 5 : 1

  // A sessão que a ilha mostra: espera por permissão > espera por resposta > trabalhando > pronta;
  // em empate, a de atividade mais recente.
  const pick = () => {
    const all = [...sessions.values()]
    if (all.length === 0) return null
    all.sort((a, b) => score(b) - score(a) || b.lastEventAt - a.lastEventAt)
    return { current: all[0], others: all.slice(1) }
  }

  const view = () => {
    const picked = pick()
    if (!picked) return { visible: false }
    const { current: s, others } = picked
    return {
      visible: true,
      id: s.id,
      phase: s.phase,
      waitKind: s.waitKind,
      waitMessage: s.waitMessage,
      tool: s.running.length ? s.running[0].name : null,
      running: s.running.length,
      tools: s.tools,
      agents: s.agents,
      turnAt: s.turnAt,
      waitAt: s.waitAt,
      startedAt: s.startedAt,
      dir: s.cwd ? s.cwd.split(/[\\/]/).filter(Boolean).pop() || s.cwd : 'sessão',
      cwd: s.cwd,
      transcript: s.transcript,
      others: others.length,
      othersWaiting: others.filter(o => o.phase === 'waiting').length,
    }
  }

  return { apply, sweep, pick, view, sessions }
}

module.exports = { createStore }
