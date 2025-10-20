import type { AppConfig } from './types'

export const DEFAULT_CONFIG: AppConfig = {
  focusMinutes: 90,
  breakMinutes: 20,
  minIntervalMinutes: 3,
  maxIntervalMinutes: 5,
  chimeMode: 'focus-only',
  autoCycle: true,
  autoLaunch: false,
  volume: 0.8,
  soundId: 'bell-soft',
  trayDisplayMode: 'time'
}

export const BUILT_IN_SOUND_INFO: Record<string, { label: string; file: string }> = {
  'bell-soft': { label: 'Soft Bell', file: 'sounds/bell-soft.wav' },
  'bell-bright': { label: 'Bright Bell', file: 'sounds/bell-bright.wav' },
  woodblock: { label: 'Wood Block', file: 'sounds/wood-block.wav' }
}
