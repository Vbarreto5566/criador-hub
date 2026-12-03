'use strict'

const http = require('node:http')
const path = require('node:path')
const { app, BrowserWindow, Notification, Menu, Tray, nativeImage, screen, ipcMain } = require('electron')

const { createStore } = require('./state')
const { gitInfo, contextTokens } = require('./info')

const PORT = Number(process.env.CLAUDE_ISLAND_PORT) || 47821
const ROUTE = '/claude-island/event'
const CONTEXT_WINDOW = Number(process.env.CLAUDE_ISLAND_CONTEXT_WINDOW) || 200_000
const TOP_OFFSET = process.env.CLAUDE_ISLAND_TOP === undefined ? 6 : Number(process.env.CLAUDE_ISLAND_TOP) || 0
const WIN = { width: 560, height: 300 }
const isMac = process.platform === 'darwin'
const isWin = process.platform === 'win32'

const store = createStore()
let win = null
let tray = null
let lastKey = ''
let lastWaitKey = ''
let detail = { branch: null, changed: 0, ctxTokens: null }
let detailFor = ''

if (!app.requestSingleInstanceLock()) app.quit()

const placeWindow = () => {
  if (!win) return
  const { bounds } = screen.getPrimaryDisplay()
  win.setBounds({
    x: Math.round(bounds.x + bounds.width / 2 - WIN.width / 2),
    y: bounds.y,
    width: WIN.width,
    height: WIN.height,
  })
}

const createWindow = () => {
  win = new BrowserWindow({
    ...WIN,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    show: false,
    backgroundColor: '#00000000',
    ...(isMac ? { type: 'panel' } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  // Transparente a cliques; só a pílula (hover) captura o ponteiro.
  win.setIgnoreMouseEvents(true, { forward: true })
  placeWindow()
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), { query: { top: String(TOP_OFFSET) } })
  win.once('ready-to-show', () => {
    win.showInactive()
    push(true)
  })
}

// ── Notificação quando a espera começa ────────────────────────────────────────────────────────
const notifyWaiting = v => {
  if (!Notification.isSupported()) return
  const title =
    v.waitKind === 'permission' ? 'Claude precisa da sua aprovação' : v.waitKind === 'input' ? 'Claude está esperando você' : 'Claude terminou'
  const body = v.waitMessage || `${v.dir}: aguardando sua resposta`
  new Notification({ title, body, silent: false }).show()
}

// ── Envio do estado para a interface ──────────────────────────────────────────────────────────
const refreshDetail = async v => {
  const key = `${v.id}|${v.cwd}`
  const [g, ctx] = await Promise.all([gitInfo(v.cwd), contextTokens(v.transcript)])
  detail = { branch: g.branch, changed: g.changed, ctxTokens: ctx }
  detailFor = key
}

const push = async (force = false) => {
  if (!win || win.isDestroyed()) return
  const v = store.view()
  if (v.visible) await refreshDetail(v)

  const out = v.visible
    ? { ...v, ...detail, ctxWindow: CONTEXT_WINDOW, detailFor }
    : { visible: false }
  delete out.transcript

  const key = JSON.stringify(out)
  if (!force && key === lastKey) return
  lastKey = key
  win.webContents.send('view', out)

  const waitKey = v.visible && v.phase === 'waiting' ? `${v.id}|${v.waitAt}` : ''
  if (waitKey && waitKey !== lastWaitKey) notifyWaiting(v)
  lastWaitKey = waitKey
}

// ── Servidor local que recebe os hooks do Claude Code ────────────────────────────────────────
const MAX_BODY = 1_000_000
const server = http.createServer((req, res) => {
  if (req.method !== 'POST' || !req.url.startsWith(ROUTE)) {
    res.writeHead(404).end()
    return
  }
  let size = 0
  const chunks = []
  req.on('data', c => {
    size += c.length
    if (size > MAX_BODY) req.destroy()
    else chunks.push(c)
  })
  req.on('end', () => {
    res.writeHead(204).end()
    try {
      if (store.apply(JSON.parse(Buffer.concat(chunks).toString('utf8')))) push()
    } catch {
      /* corpo que não é JSON: ignorado */
    }
  })
  req.on('error', () => {})
})

server.on('error', err => {
  console.error(`[island] não consegui abrir 127.0.0.1:${PORT}: ${err.message}`)
  if (err.code === 'EADDRINUSE') app.quit()
})

// ── Bandeja: único jeito de sair, já que a janela não tem moldura ───────────────────────────
const createTray = () => {
  const icon = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', isMac ? 'tray.png' : 'tray-light.png'))
  if (isMac) icon.setTemplateImage(true)
  tray = new Tray(icon)
  tray.setToolTip('Claude Dynamic Island')
  // Fora do app empacotado o executável é o próprio electron: sem o caminho do projeto ele abriria vazio.
  const loginArgs = app.isPackaged ? [] : [path.resolve(app.getAppPath())]
  const login = () => app.getLoginItemSettings({ args: loginArgs }).openAtLogin
  const menu = () =>
    Menu.buildFromTemplate([
      { label: `Ouvindo em 127.0.0.1:${PORT}`, enabled: false },
      {
        label: 'Abrir ao iniciar o computador',
        type: 'checkbox',
        checked: login(),
        click: item => app.setLoginItemSettings({ openAtLogin: item.checked, args: loginArgs }),
      },
      { type: 'separator' },
      { label: 'Sair', click: () => app.quit() },
    ])
  tray.setContextMenu(menu())
}

if (isWin) app.setAppUserModelId('com.claude.dynamic-island')

app.whenReady().then(() => {
  if (isMac && app.dock) app.dock.hide()
  server.listen(PORT, '127.0.0.1')
  createWindow()
  createTray()

  ipcMain.on('hover', (_e, isOver) => {
    if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(!isOver, { forward: true })
  })

  screen.on('display-metrics-changed', placeWindow)
  screen.on('display-added', placeWindow)
  screen.on('display-removed', placeWindow)

  setInterval(() => {
    store.sweep()
    push()
  }, 5000)
})

app.on('window-all-closed', e => e.preventDefault())
app.on('before-quit', () => server.close())
