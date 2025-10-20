import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import type { SessionCommand } from '../../shared/api'
import type { AppConfig, HistoryEntry, SessionPhase, SessionStatus } from '../../shared/types'
import { DEFAULT_CONFIG, BUILT_IN_SOUND_INFO } from '../../shared/defaults'
import { builtInSoundUrls } from '../audio/sounds'

type BuiltInSoundMap = Record<string, { label: string; file: string }>

interface AppStateValue {
  config: AppConfig | null
  status: SessionStatus | null
  history: HistoryEntry[]
  builtInSounds: BuiltInSoundMap
  isReady: boolean
  updateConfig: (update: Partial<AppConfig>) => Promise<void>
  runCommand: (command: SessionCommand) => Promise<void>
  refreshHistory: () => Promise<void>
  pickCustomSound: () => Promise<string | null>
  playPreview: (soundId: string, volume?: number, customPath?: string) => Promise<void>
  exportHistory: () => Promise<string | null>
  resetHistory: () => Promise<void>
  openSettings: () => void
  openPath: (filePath: string) => Promise<void>
}

const AppStateContext = createContext<AppStateValue | undefined>(undefined)

const DEFAULT_SOUND_ID = 'bell-soft'

const FALLBACK_SOUND_INFO = BUILT_IN_SOUND_INFO

function toFileUrl(filePath: string) {
  if (filePath.startsWith('file://')) {
    return filePath
  }
  const normalized = filePath.replace(/\\/g, '/')
  const prefix = normalized.startsWith('/') ? 'file://' : 'file:///'
  return prefix + encodeURI(normalized)
}

export const AppStateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [hasBridge] = useState(() => Boolean(window.api))
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [status, setStatus] = useState<SessionStatus | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [builtInSounds, setBuiltInSounds] = useState<BuiltInSoundMap>({})
  const [isReady, setIsReady] = useState(false)
  const playingRef = useRef<HTMLAudioElement | null>(null)
  const fallbackPhaseRef = useRef<SessionPhase>('idle')

  const ensureConfig = useCallback(
    (current?: AppConfig | null): AppConfig => current ?? DEFAULT_CONFIG,
    []
  )

  const createIdleStatus = useCallback(
    (cfg: AppConfig): SessionStatus => ({
      phase: 'idle',
      focusElapsedSeconds: 0,
      breakElapsedSeconds: 0,
      totalFocusSeconds: cfg.focusMinutes * 60,
      totalBreakSeconds: cfg.breakMinutes * 60,
      nextChimeInSeconds: null,
      chimeCount: 0,
      startedAt: null,
      endsAt: null,
      config: cfg,
      pendingPhase: 'focus'
    }),
    []
  )

  useEffect(() => {
    let disposeStatus: (() => void) | undefined
    let disposeChime: (() => void) | undefined
    let disposeConfig: (() => void) | undefined
    let disposeHistory: (() => void) | undefined

    async function bootstrap() {
      if (!hasBridge || !window.api) {
        console.warn('[App] Electron API unavailable; running in preview mode.')
        const fallbackConfig = ensureConfig(null)
        setConfig(fallbackConfig)
        setStatus(createIdleStatus(fallbackConfig))
        setHistory([])
        setBuiltInSounds(FALLBACK_SOUND_INFO)
        setIsReady(true)
        return
      }

      const api = window.api

      const [initialConfig, initialStatus, initialHistory, sounds] = await Promise.all([
        api.config.get().catch(() => null),
        api.session.getStatus().catch(() => null),
        api.history.get().catch(() => []),
        api.audio.listBuiltins().catch(() => FALLBACK_SOUND_INFO)
      ])

      const cfg = initialConfig ?? ensureConfig(null)
      setConfig(cfg)
      setStatus(initialStatus ?? createIdleStatus(cfg))
      setHistory(initialHistory ?? [])
      setBuiltInSounds(sounds)
      setIsReady(true)
    }

    bootstrap()

    if (!hasBridge || !window.api) {
      return () => {}
    }

    disposeStatus = window.api.session.onStatus((next) => {
      setStatus(next)
      setConfig(next.config)
    })

    disposeChime = window.api.session.onChime((next) => {
      setStatus(next)
      setConfig(next.config)
      void playSound(next.config)
    })

    disposeConfig = window.api.config.onUpdated((next) => {
      setConfig(next)
      syncStatusConfig(next)
    })

    disposeHistory = window.api.history.onUpdated((entries) => {
      setHistory(entries)
    })

    return () => {
      disposeStatus?.()
      disposeChime?.()
      disposeConfig?.()
      disposeHistory?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const syncStatusConfig = useCallback(
    (cfg: AppConfig) => {
      setStatus((prev) => {
        if (!prev) {
          return createIdleStatus(cfg)
        }
        return {
          ...prev,
          config: cfg,
          totalFocusSeconds: cfg.focusMinutes * 60,
          totalBreakSeconds: cfg.breakMinutes * 60
        }
      })
    },
    [createIdleStatus]
  )

  const runCommand = useCallback(
    async (command: SessionCommand) => {
      if (hasBridge && window.api) {
        const next = await window.api.session.command(command)
        setStatus(next)
        setConfig(next.config)
        return
      }

      setStatus((prev) => {
        const cfg = ensureConfig(config)
        const current = prev ?? createIdleStatus(cfg)

        switch (command) {
          case 'start-focus':
            fallbackPhaseRef.current = 'focus'
            const updated = {
              ...current,
              phase: 'focus',
              pendingPhase: null,
              config: cfg
            }
            return updated
          case 'start-break':
            fallbackPhaseRef.current = 'break'
            const updatedBreak = {
              ...current,
              phase: 'break',
              pendingPhase: null,
              config: cfg
            }
            return updatedBreak
          case 'pause':
            fallbackPhaseRef.current = current.phase === 'focus' ? 'focus' : 'break'
            return { ...current, phase: 'paused', pendingPhase: fallbackPhaseRef.current }
          case 'resume':
            const resumed = {
              ...current,
              phase: fallbackPhaseRef.current,
              pendingPhase: null,
              config: cfg
            }
            return resumed
          case 'reset':
            fallbackPhaseRef.current = 'idle'
            return createIdleStatus(cfg)
          case 'skip-break':
            fallbackPhaseRef.current = 'focus'
            return createIdleStatus(cfg)
          default:
            return current
        }
      })
    },
    [config, createIdleStatus, ensureConfig, hasBridge]
  )

  const updateConfig = useCallback(
    async (update: Partial<AppConfig>) => {
      if (hasBridge && window.api) {
        const next = await window.api.config.update(update)
        setConfig(next)
        syncStatusConfig(next)
        return
      }

      setConfig((prev) => {
        const next = { ...ensureConfig(prev), ...update }
        syncStatusConfig(next)
        return next
      })
    },
    [ensureConfig, hasBridge, syncStatusConfig]
  )

  const refreshHistory = useCallback(async () => {
    if (hasBridge && window.api) {
      const entries = await window.api.history.get()
      setHistory(entries)
    }
  }, [hasBridge])

  const exportHistory = useCallback(async () => {
    if (hasBridge && window.api) {
      return window.api.history.export()
    }
    return null
  }, [hasBridge])

  const resetHistory = useCallback(async () => {
    if (hasBridge && window.api) {
      await window.api.history.reset()
      await refreshHistory()
      return
    }
    setHistory([])
  }, [hasBridge, refreshHistory])

  const pickCustomSound = useCallback(async () => {
    if (hasBridge && window.api) {
      const path = await window.api.audio.pickCustom()
      if (!path) return null
      await updateConfig({ soundId: 'custom', customSoundPath: path })
      return path
    }
    return null
  }, [hasBridge, updateConfig])

  const openSettings = useCallback(() => {
    if (hasBridge) {
      window.api?.ui.showSettings()
    }
  }, [hasBridge])

  const openPath = useCallback(
    async (filePath: string) => {
      if (hasBridge && window.api) {
        await window.api.app.openPath(filePath)
        return
      }
      if (filePath.startsWith('http')) {
        window.open(filePath, '_blank')
      }
    },
    [hasBridge]
  )

  const resolveSoundUrl = useCallback(
    (soundId: string, customPath?: string): string | null => {
      if (soundId === 'custom') {
        if (!customPath) return null
        return toFileUrl(customPath)
      }
      const builtInPath = builtInSoundUrls[soundId]
      if (builtInPath) {
        return builtInPath
      }
      const fallback = builtInSoundUrls[DEFAULT_SOUND_ID]
      return fallback ?? null
    },
    []
  )

  const fallbackBeep = useCallback(async (volume: number) => {
    try {
      const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioContextCtor) {
        return
      }
      const ctx = new AudioContextCtor()
      const oscillator = ctx.createOscillator()
      const gain = ctx.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = 880
      gain.gain.value = volume * 0.4
      oscillator.connect(gain)
      gain.connect(ctx.destination)
      oscillator.start()
      oscillator.stop(ctx.currentTime + 0.35)
      oscillator.onended = () => {
        ctx.close().catch(() => {})
      }
    } catch (err) {
      console.error('[Audio] fallback beep failed', err)
    }
  }, [])

  const playSound = useCallback(
    async (nextConfig?: AppConfig) => {
      const effectiveConfig = nextConfig ?? config
      if (!effectiveConfig) return
      const soundUrl = resolveSoundUrl(effectiveConfig.soundId, effectiveConfig.customSoundPath)

      try {
        if (soundUrl) {
          playingRef.current?.pause()
          const audio = new Audio(soundUrl)
          audio.volume = effectiveConfig.volume
          playingRef.current = audio
          await audio.play()
          return
        }
      } catch (error) {
        console.error('[Audio] play failed', error)
      }

      await fallbackBeep(effectiveConfig.volume)
    },
    [config, fallbackBeep, resolveSoundUrl]
  )

  const playPreview = useCallback(
    async (soundId: string, volume?: number, customPath?: string) => {
      const soundUrl = resolveSoundUrl(soundId, customPath)
      if (!soundUrl) return
      try {
        playingRef.current?.pause()
        const audio = new Audio(soundUrl)
        audio.volume = volume ?? config?.volume ?? 0.8
        playingRef.current = audio
        await audio.play()
      } catch (error) {
        console.error('[Audio] preview failed', error)
        await fallbackBeep(volume ?? config?.volume ?? 0.8)
      }
    },
    [config, fallbackBeep, resolveSoundUrl]
  )

  const value = useMemo<AppStateValue>(
    () => ({
      config,
      status,
      history,
      builtInSounds,
      isReady,
      updateConfig,
      runCommand,
      refreshHistory,
      exportHistory,
      pickCustomSound,
      playPreview,
      resetHistory,
      openSettings,
      openPath
    }),
    [
      builtInSounds,
      config,
      history,
      isReady,
      exportHistory,
      pickCustomSound,
      playPreview,
      refreshHistory,
      resetHistory,
      openSettings,
      openPath,
      runCommand,
      status,
      updateConfig
    ]
  )

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
}

export function useAppState(): AppStateValue {
  const ctx = useContext(AppStateContext)
  if (!ctx) {
    throw new Error('useAppState must be used within AppStateProvider')
  }
  return ctx
}
