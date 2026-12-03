'use strict'

const { execFile } = require('node:child_process')
const fs = require('node:fs')

const GIT_TTL_MS = 5000
const gitCache = new Map()

const git = (cwd, args) =>
  new Promise(resolve => {
    execFile('git', args, { cwd, timeout: 3000, windowsHide: true }, (err, stdout) =>
      resolve(err ? null : stdout.toString())
    )
  })

// Branch e número de arquivos alterados. Só roda `git status`/`rev-parse`, ambos locais e somente leitura.
const gitInfo = async cwd => {
  if (!cwd) return { branch: null, changed: 0 }
  const hit = gitCache.get(cwd)
  if (hit && Date.now() - hit.at < GIT_TTL_MS) return hit.value

  const out = await git(cwd, ['status', '--porcelain=v2', '--branch'])
  let value = { branch: null, changed: 0 }
  if (out) {
    const lines = out.split('\n')
    const head = lines.find(l => l.startsWith('# branch.head '))?.slice(14)
    value = {
      branch: head && head !== '(detached)' ? head : null,
      changed: lines.filter(l => l && !l.startsWith('#')).length,
    }
  }
  gitCache.set(cwd, { at: Date.now(), value })
  return value
}

// Tokens de contexto: o `usage` da última resposta do assistente no transcript (jsonl).
// Lê só o fim do arquivo para não custar nada em sessões longas.
const TAIL_BYTES = 256 * 1024
const contextTokens = async file => {
  if (!file) return null
  try {
    const handle = await fs.promises.open(file, 'r')
    try {
      const { size } = await handle.stat()
      const start = Math.max(0, size - TAIL_BYTES)
      const buf = Buffer.alloc(size - start)
      await handle.read(buf, 0, buf.length, start)
      const lines = buf.toString('utf8').split('\n')
      for (let i = lines.length - 1; i >= 0; i--) {
        if (!lines[i].includes('"usage"')) continue
        try {
          const u = JSON.parse(lines[i])?.message?.usage
          if (!u) continue
          const total =
            (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0)
          if (total > 0) return total
        } catch {
          /* linha cortada no início da janela: segue para a anterior */
        }
      }
      return null
    } finally {
      await handle.close()
    }
  } catch {
    return null
  }
}

module.exports = { gitInfo, contextTokens }
