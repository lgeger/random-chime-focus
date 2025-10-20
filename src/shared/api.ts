import type { AppConfig, HistoryEntry, SessionStatus } from './types'

export type SessionCommand =
  | 'start-focus'
  | 'start-break'
  | 'pause'
  | 'resume'
  | 'reset'
  | 'skip-break'

export interface RendererApi {
  config: {
    get: () => Promise<AppConfig>
    update: (payload: Partial<AppConfig>) => Promise<AppConfig>
    onUpdated: (callback: (config: AppConfig) => void) => () => void
  }
  session: {
    getStatus: () => Promise<SessionStatus>
    command: (command: SessionCommand) => Promise<SessionStatus>
    onStatus: (callback: (status: SessionStatus) => void) => () => void
    onChime: (callback: (status: SessionStatus) => void) => () => void
  }
  history: {
    get: () => Promise<HistoryEntry[]>
    reset: () => Promise<void>
    onUpdated: (callback: (entries: HistoryEntry[]) => void) => () => void
    export: () => Promise<string | null>
  }
  audio: {
    pickCustom: () => Promise<string | null>
    listBuiltins: () => Promise<Record<string, { label: string; file: string }>>
  }
  ui: {
    showSettings: () => Promise<void>
    toggleMenu: () => Promise<void>
    resizeMenu?: (height: number) => Promise<void>
  }
  app: {
    openPath: (filePath: string) => Promise<string>
  }
}
