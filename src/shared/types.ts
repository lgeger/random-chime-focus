export type ChimeMode = 'focus-only' | 'always-on'

export interface AppConfig {
  focusMinutes: number
  breakMinutes: number
  minIntervalMinutes: number
  maxIntervalMinutes: number
  chimeMode: ChimeMode
  autoCycle: boolean
  autoLaunch: boolean
  volume: number
  soundId: string
  customSoundPath?: string
  trayDisplayMode: 'time' | 'icon'
}

export interface HistoryEntry {
  id: string
  startedAt: string
  endedAt: string | null
  focusMinutes: number
  breakMinutes: number
  chimeCount: number
  wasCompleted: boolean
  notes?: string
}

export type SessionPhase = 'idle' | 'focus' | 'break' | 'paused'

export interface SessionStatus {
  phase: SessionPhase
  focusElapsedSeconds: number
  breakElapsedSeconds: number
  totalFocusSeconds: number
  totalBreakSeconds: number
  nextChimeInSeconds: number | null
  chimeCount: number
  startedAt: string | null
  endsAt: string | null
  config: AppConfig
  pendingPhase: 'focus' | 'break' | null
}
