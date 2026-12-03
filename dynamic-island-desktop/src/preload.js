'use strict'

const { contextBridge, ipcRenderer } = require('electron')

// A interface só recebe o view model e avisa quando o ponteiro entra/sai da ilha.
contextBridge.exposeInMainWorld('claudeIsland', {
  onView: fn => ipcRenderer.on('view', (_e, view) => fn(view)),
  hover: isOver => ipcRenderer.send('hover', Boolean(isOver)),
})
