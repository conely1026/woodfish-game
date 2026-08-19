const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('woodfishDesktop', {
  getAssets: () => ipcRenderer.invoke('assets:get'),
  chooseImage: (kind) => ipcRenderer.invoke('assets:choose', kind),
  resetImage: (kind) => ipcRenderer.invoke('assets:reset', kind),
  getPresets: () => ipcRenderer.invoke('presets:get'),
  savePreset: (preset) => ipcRenderer.invoke('presets:save', preset),
  setExpanded: (expanded) => ipcRenderer.invoke('window:set-expanded', Boolean(expanded)),
  setToolbarCollapsed: (collapsed) => ipcRenderer.invoke('window:set-toolbar-collapsed', Boolean(collapsed)),
  getScale: () => ipcRenderer.invoke('window:get-scale'),
  setScale: (scale) => ipcRenderer.invoke('window:set-scale', Number(scale)),
  onScaleChanged: (callback) => {
    const listener = (_event, scale) => callback(scale)
    ipcRenderer.on('window:scale-changed', listener)
    return () => ipcRenderer.removeListener('window:scale-changed', listener)
  },
  setIgnoreMouseEvents: (ignore) => ipcRenderer.send('window:set-ignore-mouse-events', Boolean(ignore)),
  startDrag: (point) => ipcRenderer.send('window:drag-start', point),
  moveDrag: (point) => ipcRenderer.send('window:drag-move', point),
  endDrag: () => ipcRenderer.send('window:drag-end'),
  startResize: (point) => ipcRenderer.send('window:resize-start', point),
  moveResize: (point) => ipcRenderer.send('window:resize-move', point),
  endResize: () => ipcRenderer.send('window:resize-end'),
  quit: () => ipcRenderer.invoke('app:quit'),
})
