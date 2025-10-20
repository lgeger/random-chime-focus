import { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, dialog, shell } from 'electron'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { ConfigStore } from './persistence/configStore'
import { HistoryStore } from './persistence/historyStore'
import { SessionController } from './session/sessionController'
import { AppConfig, SessionStatus } from '../shared/types'
import { DEFAULT_CONFIG, BUILT_IN_SOUNDS } from './defaults'

const isMac = process.platform === 'darwin'
const configStore = new ConfigStore()
const historyStore = new HistoryStore()
const sessionController = new SessionController(configStore, historyStore)

let tray: Tray | null = null
let menuWindow: BrowserWindow | null = null
let settingsWindow: BrowserWindow | null = null
let settingsWindowReadyToShow = false
let pendingSettingsShow = false

const fallbackTrayIcon = nativeImage.createFromDataURL(
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Rjp5q0AAAAASUVORK5CYII='
)
if (isMac) {
  fallbackTrayIcon.setTemplateImage(true)
}

function getPreloadPath() {
  const preloadDir = path.join(__dirname, '../preload')
  const jsPath = path.join(preloadDir, 'index.js')
  if (existsSync(jsPath)) {
    return jsPath
  }
  return path.join(preloadDir, 'index.mjs')
}

function resolveAssetPath(filename: string) {
  const baseDir = app.isPackaged ? process.resourcesPath : process.cwd()
  return path.join(baseDir, 'assets', filename)
}

function loadTrayIcon(): nativeImage | null {
  const iconFile = isMac ? 'iconTemplateWhite.png' : 'iconTemplate.png'
  const iconPath = resolveAssetPath(iconFile)
  if (!existsSync(iconPath)) {
    return null
  }
  let image = nativeImage.createFromPath(iconPath)
  if (image.isEmpty()) {
    return null
  }
  image = image.resize({ width: 18, height: 18 })
  if (isMac) {
    image.setTemplateImage(true)
  }
  return image
}

function getRendererDistPath() {
  return path.join(__dirname, '../../dist-renderer')
}

function resolveRendererUrl(view: string) {
  const devServerUrl = process.env['ELECTRON_RENDERER_URL'] ?? process.env['VITE_DEV_SERVER_URL']
  if (devServerUrl) {
    return `${devServerUrl}#/${view}`
  }
  const prodPath = path.join(getRendererDistPath(), 'index.html')
  const fileUrl = pathToFileURL(prodPath).toString()
  return `${fileUrl}#/${view}`
}

function isAppQuitting(): boolean {
  return Boolean((app as unknown as { isQuitting?: boolean }).isQuitting)
}

function createMenuWindow() {
  menuWindow = new BrowserWindow({
    width: 360,
    height: 450,
    show: false,
    frame: false,
    resizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    vibrancy: isMac ? 'sidebar' : undefined,
    visualEffectState: isMac ? 'active' : undefined,
    alwaysOnTop: true,
    useContentSize: true,
    webPreferences: {
      preload: getPreloadPath(),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    }
  })

  menuWindow.on('blur', () => {
    if (!menuWindow) return
    if (!menuWindow.webContents.isDevToolsOpened()) {
      menuWindow.hide()
    }
  })

  void menuWindow.loadURL(resolveRendererUrl('menu'))
  return menuWindow
}

function createSettingsWindow() {
  settingsWindow = new BrowserWindow({
    width: 720,
    height: 560,
    show: false,
    resizable: true,
    title: '随机提示音专注',
    webPreferences: {
      preload: getPreloadPath(),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    }
  })

  settingsWindow.on('close', (event) => {
    if (!settingsWindow) return
    if (!isAppQuitting()) {
      event.preventDefault()
      settingsWindow.hide()
    }
  })

  settingsWindow.on('closed', () => {
    settingsWindow = null
    settingsWindowReadyToShow = false
    pendingSettingsShow = false
  })

  settingsWindowReadyToShow = false

  settingsWindow.on('ready-to-show', () => {
    settingsWindowReadyToShow = true
    if (pendingSettingsShow) {
      settingsWindow?.show()
      settingsWindow?.focus()
      pendingSettingsShow = false
    }
  })

  settingsWindow.webContents.on('did-finish-load', () => {
    if (pendingSettingsShow) {
      settingsWindow?.show()
      settingsWindow?.focus()
      pendingSettingsShow = false
    }
  })

  settingsWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error('[SettingsWindow] failed to load', { errorCode, errorDescription, validatedURL })
  })

  if (!app.isPackaged) {
    settingsWindow.webContents.openDevTools({ mode: 'detach' })
  }

  const targetUrl = resolveRendererUrl('settings')
  console.info('[SettingsWindow] loading', targetUrl)
  void settingsWindow.loadURL(targetUrl)
  return settingsWindow
}

function createTray() {
  const trayIcon = loadTrayIcon() ?? fallbackTrayIcon
  tray = new Tray(trayIcon)
  tray.setToolTip('随机提示音专注')
  const initialStatus = sessionController.getStatus()
  updateTrayStatus(initialStatus)
  tray.on('click', (_event, bounds) => {
    toggleMenuWindow(bounds)
  })

  tray.on('right-click', () => {
    const contextMenu = Menu.buildFromTemplate([
      { label: '开始专注', click: () => void sessionController.startFocus() },
      { label: '暂停', click: () => sessionController.pause() },
      { type: 'separator' },
      { label: '打开设置', click: () => showSettingsWindow() },
      { type: 'separator' },
      {
        label: '退出',
        click: () => {
          ;(app as unknown as { isQuitting?: boolean }).isQuitting = true
          app.quit()
        }
      }
    ])
    tray?.popUpContextMenu(contextMenu)
  })
}

function toggleMenuWindow(bounds?: Electron.Rectangle) {
  if (!menuWindow) {
    createMenuWindow()
  }
  if (!menuWindow) return

  if (menuWindow.isVisible()) {
    menuWindow.hide()
    return
  }

  if (bounds) {
    const { x, y, width, height } = bounds
    const windowBounds = menuWindow.getBounds()
    let trayX = Math.round(x + width / 2 - windowBounds.width / 2)
    const trayY = Math.round(y + height)

    if (!isMac) {
      trayX = Math.round(x - windowBounds.width / 2)
    }
    menuWindow.setPosition(trayX, trayY, false)
  }

  menuWindow.show()
  menuWindow.focus()
}

function showSettingsWindow() {
  if (!settingsWindow || settingsWindow.isDestroyed()) {
    pendingSettingsShow = true
    createSettingsWindow()
    return
  }

  if (!settingsWindowReadyToShow || settingsWindow.webContents.isLoading()) {
    pendingSettingsShow = true
    if (!settingsWindow.webContents.isLoading()) {
      void settingsWindow.webContents.reload()
    }
    return
  }

  settingsWindow.show()
  settingsWindow.focus()
}

function broadcast(channel: string, payload: unknown) {
  const targets: BrowserWindow[] = []
  if (menuWindow) targets.push(menuWindow)
  if (settingsWindow) targets.push(settingsWindow)
  for (const win of targets) {
    win.webContents.send(channel, payload)
  }
}

async function syncAutoLaunch(config: AppConfig) {
  if (!app.isPackaged) {
    return
  }
  try {
    app.setLoginItemSettings({
      openAtLogin: config.autoLaunch,
      args: []
    })
  } catch (error) {
    console.error('[AutoLaunch] failed to sync', error)
  }
}

function updateTrayStatus(status: SessionStatus) {
  if (!tray) return
  const config = status.config
  let tooltip = '随机提示音专注'
  let label = ''

  const focusRemaining = Math.max(status.totalFocusSeconds - status.focusElapsedSeconds, 0)
  const breakRemaining = Math.max(status.totalBreakSeconds - status.breakElapsedSeconds, 0)

  if (status.phase === 'focus') {
    const minutesLeft = Math.ceil(focusRemaining / 60)
    tooltip = `专注中 · 剩余 ${minutesLeft} 分钟`
    if (config.trayDisplayMode === 'time') {
      label = `${minutesLeft}`
    }
  } else if (status.phase === 'break') {
    const minutesLeft = Math.ceil(breakRemaining / 60)
    tooltip = `休息中 · 剩余 ${minutesLeft} 分钟`
    if (config.trayDisplayMode === 'time') {
      label = `${minutesLeft}`
    }
  } else if (status.phase === 'paused') {
    tooltip = '已暂停'
    if (config.trayDisplayMode === 'time') {
      label = '暂停'
    }
  } else {
    tooltip = '待开始'
    if (config.trayDisplayMode === 'time') {
      label = '待开始'
    }
  }

  tray.setToolTip(tooltip)
  tray.setTitle(label)
}

async function bootstrap() {
  await configStore.load()
  await historyStore.load()

  sessionController.on('status', (status) => {
    updateTrayStatus(status)
    broadcast('session:status', status)
  })

  sessionController.on('chime', (status) => {
    broadcast('session:chime', status)
  })

  await syncAutoLaunch(configStore.getCached())

  createMenuWindow()
  createTray()

  if (isMac) {
    app.dock.hide()
  }

  broadcast('config:ready', configStore.getCached())
  broadcast('history:ready', historyStore.getCached())
}

app.whenReady().then(async () => {
  await bootstrap()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMenuWindow()
    }
  })
})

app.on('before-quit', () => {
  // mark to skip hiding windows on close
  ;(app as unknown as { isQuitting?: boolean }).isQuitting = true
})

app.on('window-all-closed', (event) => {
  event.preventDefault()
})

ipcMain.handle('config:get', async () => {
  return configStore.getCached()
})

ipcMain.handle('config:update', async (_event, payload: Partial<AppConfig>) => {
  const current = configStore.getCached()
  const next: AppConfig = { ...current, ...payload }
  await configStore.save(next)
  await sessionController.handleConfigUpdated(next)
  await syncAutoLaunch(next)
  broadcast('config:updated', next)
  updateTrayStatus(sessionController.getStatus())
  return next
})

ipcMain.handle('history:get', async () => {
  return historyStore.getCached()
})

ipcMain.handle('history:reset', async () => {
  await historyStore.reset()
  broadcast('history:updated', historyStore.getCached())
})

ipcMain.handle('history:export', async () => {
  const file = await dialog.showSaveDialog({
    title: '导出历史记录',
    defaultPath: `随机提示音历史-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }]
  })

  if (file.canceled || !file.filePath) {
    return null
  }

  const payload = {
    exportedAt: new Date().toISOString(),
    entries: historyStore.getCached()
  }

  await writeFile(file.filePath, JSON.stringify(payload, null, 2), 'utf-8')
  return file.filePath
})

ipcMain.handle('session:command', async (_event, command: string) => {
  switch (command) {
    case 'start-focus':
      await sessionController.startFocus()
      break
    case 'start-break':
      await sessionController.startBreak()
      break
    case 'pause':
      sessionController.pause()
      break
    case 'resume':
      sessionController.resume()
      break
    case 'reset':
      await sessionController.reset()
      break
    case 'skip-break':
      await sessionController.skipBreak()
      break
    default:
      throw new Error(`Unknown session command: ${command}`)
  }
  return sessionController.getStatus()
})

ipcMain.handle('session:status', async () => {
  return sessionController.getStatus()
})

ipcMain.handle('ui:show-settings', () => {
  showSettingsWindow()
})

ipcMain.handle('ui:toggle-menu', () => {
  toggleMenuWindow()
})

ipcMain.handle('ui:resize-menu', (_event, height: number) => {
  if (!menuWindow) return
  const { width } = menuWindow.getContentBounds()
  const clampedHeight = Math.max(360, Math.min(height, 560))
  menuWindow.setContentSize(width, Math.round(clampedHeight))
})

ipcMain.handle('audio:pick-custom', async () => {
  const file = await dialog.showOpenDialog({
    filters: [
      { name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'aac'] },
      { name: 'All Files', extensions: ['*'] }
    ],
    properties: ['openFile']
  })

  if (file.canceled || file.filePaths.length === 0) {
    return null
  }
  return file.filePaths[0]
})

ipcMain.handle('audio:list-builtins', () => {
  return BUILT_IN_SOUNDS
})

ipcMain.handle('app:open-path', (_event, filePath: string) => {
  return shell.openPath(filePath)
})
