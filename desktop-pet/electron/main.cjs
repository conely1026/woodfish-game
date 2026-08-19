const { app, BrowserWindow, dialog, ipcMain, screen } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')

const PET_BASE_SIZE = { width: 312, height: 242 }
const PET_COLLAPSED_HEIGHT = 196
const SETTINGS_WIDTH = 380
const SETTINGS_FIXED_HEIGHT = 346
const MIN_SCALE = 0.65
const MAX_SCALE = 1.5
const IMAGE_KINDS = new Set(['woodfish', 'mallet'])
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp'])
const PRESET_ACTIONS = new Set(['strike', 'tease', 'cast'])
const MAX_IMAGE_BYTES = 15 * 1024 * 1024
const DEFAULT_PRESET_COPY = {
  scoreLabel: '功德',
  blessingText: '功德 +1',
  tapHint: '轻敲一下 · 长按拖动',
}
const DEFAULT_IMAGE_TRANSFORM = { x: 0, y: 0, rotation: 0, scale: 100 }

let mainWindow = null
let isQuitting = false
let expanded = false
let toolbarCollapsed = false
let windowScale = 1
let dragSession = null
let resizeSession = null

const hasLock = app.requestSingleInstanceLock()
if (!hasLock) {
  app.quit()
}

function statePath() {
  return path.join(app.getPath('userData'), 'window-state.json')
}

function assetsDirectory() {
  return path.join(app.getPath('userData'), 'custom-assets')
}

function presetsDirectory() {
  return path.join(app.getPath('userData'), 'presets')
}

function presetsIndexPath() {
  return path.join(presetsDirectory(), 'presets.json')
}

async function readWindowState() {
  try {
    return JSON.parse(await fs.readFile(statePath(), 'utf8'))
  } catch {
    return null
  }
}

async function writeWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  const { x, y } = mainWindow.getBounds()
  await fs.writeFile(statePath(), JSON.stringify({ x, y, scale: windowScale }), 'utf8').catch(() => {})
}

function clampScale(scale) {
  return Math.min(Math.max(Number(scale) || 1, MIN_SCALE), MAX_SCALE)
}

function snapScale(scale) {
  return Math.round(clampScale(scale) * 20) / 20
}

function petBaseHeight() {
  return toolbarCollapsed ? PET_COLLAPSED_HEIGHT : PET_BASE_SIZE.height
}

function scaledSize(scale = windowScale, isExpanded = expanded) {
  const petWidth = Math.round(PET_BASE_SIZE.width * scale)
  const petHeight = Math.round(petBaseHeight() * scale)
  return {
    width: isExpanded ? Math.max(SETTINGS_WIDTH, petWidth) : petWidth,
    height: isExpanded ? SETTINGS_FIXED_HEIGHT + petHeight : petHeight,
  }
}

function maxScaleForDisplay(bounds, isExpanded = expanded) {
  const display = screen.getDisplayMatching(bounds)
  const availableHeight = isExpanded ? display.workArea.height - SETTINGS_FIXED_HEIGHT : display.workArea.height
  return Math.max(
    MIN_SCALE,
    Math.min(MAX_SCALE, display.workArea.width / PET_BASE_SIZE.width, availableHeight / petBaseHeight()),
  )
}

function emitScaleChanged() {
  mainWindow?.webContents.send('window:scale-changed', windowScale)
}

function applyWindowScale(nextScale, animate = false) {
  if (!mainWindow || mainWindow.isDestroyed()) return windowScale
  const previous = mainWindow.getBounds()
  windowScale = Math.min(snapScale(nextScale), maxScaleForDisplay(previous))
  const size = scaledSize()
  const target = clampBounds(
    Math.round(previous.x + (previous.width - size.width) / 2),
    previous.y + previous.height - size.height,
    size.width,
    size.height,
  )
  mainWindow.setBounds(target, animate)
  emitScaleChanged()
  writeWindowState()
  return windowScale
}

function clampBounds(x, y, width, height) {
  const hasPoint = Number.isFinite(x) && Number.isFinite(y)
  const display = hasPoint ? screen.getDisplayNearestPoint({ x, y }) : screen.getPrimaryDisplay()
  const work = display.workArea
  return {
    x: Math.min(Math.max(x ?? work.x + work.width - width - 24, work.x), work.x + work.width - width),
    y: Math.min(Math.max(y ?? work.y + work.height - height - 24, work.y), work.y + work.height - height),
    width,
    height,
  }
}

function isMainSender(event) {
  return mainWindow && !mainWindow.isDestroyed() && BrowserWindow.fromWebContents(event.sender) === mainWindow
}

async function createWindow() {
  const saved = await readWindowState()
  windowScale = snapScale(saved?.scale)
  const initialSize = scaledSize(windowScale, false)
  const bounds = clampBounds(saved?.x, saved?.y, initialSize.width, initialSize.height)

  mainWindow = new BrowserWindow({
    ...bounds,
    transparent: true,
    frame: false,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.setAlwaysOnTop(true, 'floating')
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  mainWindow.webContents.setZoomFactor(1)
  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const expected = process.env.VITE_DEV_SERVER_URL
    if (!expected || !url.startsWith(expected)) event.preventDefault()
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    await mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    await mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }
  mainWindow.webContents.setZoomFactor(1)

  mainWindow.on('moved', () => writeWindowState())
  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

async function removeKindAssets(kind) {
  const directory = assetsDirectory()
  let files = []
  try {
    files = await fs.readdir(directory)
  } catch {
    return
  }
  await Promise.all(
    files
      .filter((file) => file.startsWith(`${kind}.`))
      .map((file) => fs.unlink(path.join(directory, file)).catch(() => {})),
  )
}

function mimeFromExtension(extension) {
  if (extension === '.jpg' || extension === '.jpeg') return 'image/jpeg'
  if (extension === '.webp') return 'image/webp'
  return 'image/png'
}

async function readKindAsset(kind) {
  if (!IMAGE_KINDS.has(kind)) return null
  const directory = assetsDirectory()
  let files = []
  try {
    files = await fs.readdir(directory)
  } catch {
    return null
  }
  const file = files.find((candidate) => candidate.startsWith(`${kind}.`))
  if (!file) return null
  const extension = path.extname(file).toLowerCase()
  const buffer = await fs.readFile(path.join(directory, file))
  return `data:${mimeFromExtension(extension)};base64,${buffer.toString('base64')}`
}

async function readPresetIndex() {
  try {
    const parsed = JSON.parse(await fs.readFile(presetsIndexPath(), 'utf8'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

async function writePresetIndex(presets) {
  await fs.mkdir(presetsDirectory(), { recursive: true })
  await fs.writeFile(presetsIndexPath(), JSON.stringify(presets, null, 2), 'utf8')
}

function decodePresetImage(dataUrl) {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([a-z0-9+/=]+)$/i.exec(dataUrl ?? '')
  if (!match) throw new Error('预设图片格式不正确')
  const extension = match[1].toLowerCase() === 'image/jpeg' ? '.jpg' : `.${match[1].split('/')[1].toLowerCase()}`
  const buffer = Buffer.from(match[2], 'base64')
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) throw new Error('每张预设图片需小于 15 MB')
  return { buffer, extension }
}

function sanitizePresetCopy(copy) {
  return Object.fromEntries(
    Object.entries(DEFAULT_PRESET_COPY).map(([key, fallback]) => [
      key,
      typeof copy?.[key] === 'string' ? copy[key].slice(0, 60) : fallback,
    ]),
  )
}

function sanitizeImageTransform(value) {
  const clamp = (input, min, max, fallback) => {
    const number = Number(input)
    return Number.isFinite(number) ? Math.min(Math.max(number, min), max) : fallback
  }
  return {
    x: clamp(value?.x, -120, 120, DEFAULT_IMAGE_TRANSFORM.x),
    y: clamp(value?.y, -120, 120, DEFAULT_IMAGE_TRANSFORM.y),
    rotation: clamp(value?.rotation, -180, 180, DEFAULT_IMAGE_TRANSFORM.rotation),
    scale: clamp(value?.scale, 50, 200, DEFAULT_IMAGE_TRANSFORM.scale),
  }
}

function sanitizePresetTransforms(value) {
  return {
    woodfish: sanitizeImageTransform(value?.woodfish),
    mallet: sanitizeImageTransform(value?.mallet),
  }
}

async function hydratePreset(preset) {
  try {
    const directory = path.join(presetsDirectory(), preset.id)
    const woodfishBuffer = await fs.readFile(path.join(directory, preset.woodfishFile))
    const malletBuffer = await fs.readFile(path.join(directory, preset.malletFile))
    return {
      id: preset.id,
      slot: preset.slot,
      name: preset.name,
      action: preset.action,
      copy: sanitizePresetCopy(preset.copy),
      transforms: sanitizePresetTransforms(preset.transforms),
      assets: {
        woodfish: `data:${mimeFromExtension(path.extname(preset.woodfishFile).toLowerCase())};base64,${woodfishBuffer.toString('base64')}`,
        mallet: `data:${mimeFromExtension(path.extname(preset.malletFile).toLowerCase())};base64,${malletBuffer.toString('base64')}`,
      },
    }
  } catch {
    return null
  }
}

ipcMain.handle('window:set-expanded', (_event, nextExpanded) => {
  if (!mainWindow || mainWindow.isDestroyed()) return false
  const previous = mainWindow.getBounds()
  expanded = Boolean(nextExpanded)
  windowScale = Math.min(windowScale, maxScaleForDisplay(previous))
  const size = scaledSize()
  const target = clampBounds(
    Math.round(previous.x + (previous.width - size.width) / 2),
    previous.y + previous.height - size.height,
    size.width,
    size.height,
  )
  mainWindow.setBounds(target, true)
  return true
})

ipcMain.handle('window:set-toolbar-collapsed', (event, nextCollapsed) => {
  if (!isMainSender(event)) return false
  const previous = mainWindow.getBounds()
  toolbarCollapsed = Boolean(nextCollapsed)
  windowScale = Math.min(windowScale, maxScaleForDisplay(previous))
  const size = scaledSize()
  const target = clampBounds(
    Math.round(previous.x + (previous.width - size.width) / 2),
    previous.y + previous.height - size.height,
    size.width,
    size.height,
  )
  mainWindow.setBounds(target, true)
  return true
})

ipcMain.handle('window:get-scale', (event) => isMainSender(event) ? windowScale : 1)

ipcMain.handle('window:set-scale', (event, nextScale) => {
  if (!isMainSender(event)) return windowScale
  return applyWindowScale(nextScale, false)
})

ipcMain.on('window:set-ignore-mouse-events', (event, ignore) => {
  if (!isMainSender(event)) return
  mainWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true })
})

ipcMain.on('window:drag-start', (event, point) => {
  if (!isMainSender(event) || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return
  dragSession = { point, bounds: mainWindow.getBounds() }
})

ipcMain.on('window:drag-move', (event, point) => {
  if (!isMainSender(event) || !dragSession || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return
  const { bounds, point: start } = dragSession
  const target = clampBounds(
    Math.round(bounds.x + point.x - start.x),
    Math.round(bounds.y + point.y - start.y),
    bounds.width,
    bounds.height,
  )
  mainWindow.setPosition(target.x, target.y)
})

ipcMain.on('window:drag-end', (event) => {
  if (!isMainSender(event)) return
  dragSession = null
  writeWindowState()
})

ipcMain.on('window:resize-start', (event, point) => {
  if (!isMainSender(event) || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return
  resizeSession = { point, bounds: mainWindow.getBounds(), scale: windowScale }
})

ipcMain.on('window:resize-move', (event, point) => {
  if (!isMainSender(event) || !resizeSession || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return
  const { bounds, point: start, scale: startScale } = resizeSession
  windowScale = Math.min(snapScale(startScale + (point.x - start.x) / PET_BASE_SIZE.width), maxScaleForDisplay(bounds))
  const size = scaledSize()
  mainWindow.setBounds(clampBounds(bounds.x, bounds.y, size.width, size.height))
  emitScaleChanged()
})

ipcMain.on('window:resize-end', (event) => {
  if (!isMainSender(event)) return
  resizeSession = null
  writeWindowState()
})

ipcMain.handle('assets:get', async () => ({
  woodfish: await readKindAsset('woodfish'),
  mallet: await readKindAsset('mallet'),
}))

ipcMain.handle('assets:choose', async (_event, kind) => {
  if (!IMAGE_KINDS.has(kind) || !mainWindow) return { ok: false, error: '不支持的素材类型' }
  const result = await dialog.showOpenDialog(mainWindow, {
    title: kind === 'woodfish' ? '选择主体图片' : '选择动作图片',
    properties: ['openFile'],
    filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
  })
  if (result.canceled || result.filePaths.length === 0) return { ok: false, canceled: true }

  const source = result.filePaths[0]
  const extension = path.extname(source).toLowerCase()
  if (!IMAGE_EXTENSIONS.has(extension)) return { ok: false, error: '请选择 PNG、JPG 或 WebP 图片' }
  const stats = await fs.stat(source)
  if (stats.size > MAX_IMAGE_BYTES) return { ok: false, error: '图片不能超过 15 MB' }

  await fs.mkdir(assetsDirectory(), { recursive: true })
  await removeKindAssets(kind)
  const destination = path.join(assetsDirectory(), `${kind}${extension}`)
  await fs.copyFile(source, destination)
  return { ok: true, dataUrl: await readKindAsset(kind) }
})

ipcMain.handle('assets:reset', async (_event, kind) => {
  if (!IMAGE_KINDS.has(kind)) return false
  await removeKindAssets(kind)
  return true
})

ipcMain.handle('presets:get', async (event) => {
  if (!isMainSender(event)) return []
  const stored = (await readPresetIndex())
    .filter((preset) => Number.isInteger(preset?.slot) && preset.slot >= 1 && preset.slot <= 3)
    .sort((a, b) => a.slot - b.slot)
    .slice(0, 3)
  const hydrated = await Promise.all(stored.map(hydratePreset))
  return hydrated.filter(Boolean)
})

ipcMain.handle('presets:save', async (event, payload) => {
  if (!isMainSender(event)) return { ok: false, error: '无法保存预设' }
  try {
    const name = String(payload?.name ?? '').trim().slice(0, 30)
    const action = String(payload?.action ?? '')
    const slot = Number(payload?.slot)
    if (!name) return { ok: false, error: '请填写预设名称' }
    if (!PRESET_ACTIONS.has(action)) return { ok: false, error: '不支持的动作类型' }
    if (!Number.isInteger(slot) || slot < 1 || slot > 3) return { ok: false, error: '请选择自定义预设槽位' }

    const woodfish = decodePresetImage(payload?.assets?.woodfish)
    const mallet = decodePresetImage(payload?.assets?.mallet)
    const id = `custom-slot-${slot}`
    const directory = path.join(presetsDirectory(), id)
    const woodfishFile = `woodfish${woodfish.extension}`
    const malletFile = `mallet${mallet.extension}`
    await fs.mkdir(directory, { recursive: true })
    await Promise.all([
      fs.writeFile(path.join(directory, woodfishFile), woodfish.buffer),
      fs.writeFile(path.join(directory, malletFile), mallet.buffer),
    ])

    const stored = {
      id,
      slot,
      name,
      action,
      copy: sanitizePresetCopy(payload?.copy),
      transforms: sanitizePresetTransforms(payload?.transforms),
      woodfishFile,
      malletFile,
    }
    const index = await readPresetIndex()
    const nextIndex = [...index.filter((preset) => preset?.slot !== slot), stored].sort((a, b) => a.slot - b.slot)
    await writePresetIndex(nextIndex)
    return { ok: true, preset: await hydratePreset(stored) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '保存预设失败' }
  }
})

ipcMain.handle('app:quit', () => {
  isQuitting = true
  app.quit()
})

app.on('second-instance', () => {
  if (!mainWindow) return
  if (!mainWindow.isVisible()) mainWindow.show()
  mainWindow.focus()
})

app.whenReady().then(() => {
  app.setAppUserModelId('com.conely.woodfishpet')
  return createWindow()
})

app.on('before-quit', () => {
  isQuitting = true
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' || isQuitting) app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
