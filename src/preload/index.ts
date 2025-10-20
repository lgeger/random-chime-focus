import { contextBridge, ipcRenderer } from 'electron'
import type { RendererApi } from '../shared/api'
import type { AppConfig, HistoryEntry, SessionStatus } from '../shared/types'

const api: RendererApi = {
  config: {
    get: (): Promise<AppConfig> => ipcRenderer.invoke('config:get'),
    update: (payload: Partial<AppConfig>): Promise<AppConfig> =>
      ipcRenderer.invoke('config:update', payload),
    onUpdated: (callback: (config: AppConfig) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, config: AppConfig) => callback(config)
      ipcRenderer.on('config:updated', listener)
      ipcRenderer.on('config:ready', listener)
      return () => {
        ipcRenderer.removeListener('config:updated', listener)
        ipcRenderer.removeListener('config:ready', listener)
      }
    }
  },
  session: {
    getStatus: (): Promise<SessionStatus> => ipcRenderer.invoke('session:status'),
    command: (command: SessionCommand): Promise<SessionStatus> =>
      ipcRenderer.invoke('session:command', command),
    onStatus: (callback: (status: SessionStatus) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, status: SessionStatus) => callback(status)
      ipcRenderer.on('session:status', listener)
      return () => ipcRenderer.removeListener('session:status', listener)
    },
    onChime: (callback: (status: SessionStatus) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, status: SessionStatus) => callback(status)
      ipcRenderer.on('session:chime', listener)
      return () => ipcRenderer.removeListener('session:chime', listener)
    }
  },
  history: {
    get: (): Promise<HistoryEntry[]> => ipcRenderer.invoke('history:get'),
    reset: (): Promise<void> => ipcRenderer.invoke('history:reset'),
    onUpdated: (callback: (entries: HistoryEntry[]) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, entries: HistoryEntry[]) =>
        callback(entries)
      ipcRenderer.on('history:updated', listener)
      ipcRenderer.on('history:ready', listener)
      return () => {
        ipcRenderer.removeListener('history:updated', listener)
        ipcRenderer.removeListener('history:ready', listener)
      }
    },
    export: (): Promise<string | null> => ipcRenderer.invoke('history:export')
  },
  audio: {
    pickCustom: (): Promise<string | null> => ipcRenderer.invoke('audio:pick-custom'),
    listBuiltins: (): Promise<Record<string, { label: string; file: string }>> =>
      ipcRenderer.invoke('audio:list-builtins')
  },
  ui: {
    showSettings: (): Promise<void> => ipcRenderer.invoke('ui:show-settings'),
    toggleMenu: (): Promise<void> => ipcRenderer.invoke('ui:toggle-menu'),
    resizeMenu: (height: number): Promise<void> => ipcRenderer.invoke('ui:resize-menu', height)
  },
  app: {
    openPath: (filePath: string): Promise<string> => ipcRenderer.invoke('app:open-path', filePath)
  }
}

contextBridge.exposeInMainWorld('api', api)

declare global {
  // eslint-disable-next-line no-unused-vars
  interface Window {
    api: typeof api
  }
}
