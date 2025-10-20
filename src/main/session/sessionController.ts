import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import { ConfigStore } from '../persistence/configStore'
import { HistoryStore } from '../persistence/historyStore'
import { AppConfig, HistoryEntry, SessionPhase, SessionStatus } from '../../shared/types'

type SessionEventMap = {
  status: SessionStatus
  chime: SessionStatus
}

interface ActiveTimers {
  tick?: NodeJS.Timeout
  chime?: NodeJS.Timeout
}

export class SessionController extends EventEmitter<SessionEventMap> {
  private phase: SessionPhase = 'idle'
  private pendingPhase: 'focus' | 'break' | null = null
  private timers: ActiveTimers = {}
  private focusElapsedSeconds = 0
  private breakElapsedSeconds = 0
  private chimeCount = 0
  private currentHistoryId: string | null = null
  private pausedPhase: SessionPhase | null = null
  private startedAt: Date | null = null
  private endsAt: Date | null = null
  private nextChimeAt: number | null = null

  constructor(
    private readonly configStore: ConfigStore,
    private readonly historyStore: HistoryStore
  ) {
    super()
  }

  getStatus(): SessionStatus {
    const config = this.configStore.getCached()
    return {
      phase: this.phase,
      focusElapsedSeconds: this.focusElapsedSeconds,
      breakElapsedSeconds: this.breakElapsedSeconds,
      totalFocusSeconds: config.focusMinutes * 60,
      totalBreakSeconds: config.breakMinutes * 60,
      nextChimeInSeconds: this.calculateNextChimeSeconds(),
      chimeCount: this.chimeCount,
      startedAt: this.startedAt ? this.startedAt.toISOString() : null,
      endsAt: this.endsAt ? this.endsAt.toISOString() : null,
      config,
      pendingPhase: this.pendingPhase
    }
  }

  async startFocus(): Promise<void> {
    const config = this.configStore.getCached()
    this.clearTimers()

    if (this.phase === 'focus' && this.pausedPhase === null) {
      return
    }

    if (this.phase === 'paused' && this.pausedPhase === 'focus') {
      this.resumeFromPause()
      return
    }

    this.phase = 'focus'
    this.pendingPhase = null
    this.focusElapsedSeconds = 0
    this.breakElapsedSeconds = 0
    this.chimeCount = 0
    this.startedAt = new Date()
    this.endsAt = new Date(this.startedAt.getTime() + config.focusMinutes * 60 * 1000)
    this.currentHistoryId = randomUUID()

    const entry: HistoryEntry = {
      id: this.currentHistoryId,
      startedAt: this.startedAt.toISOString(),
      endedAt: null,
      focusMinutes: 0,
      breakMinutes: 0,
      chimeCount: 0,
      wasCompleted: false
    }
    await this.historyStore.append(entry)

    this.scheduleTick()
    this.scheduleNextChime()
    this.emitStatus()
  }

  async startBreak(): Promise<void> {
    const config = this.configStore.getCached()
    if (this.phase === 'break') {
      return
    }

    if (!this.currentHistoryId) {
      this.currentHistoryId = randomUUID()
      this.startedAt = new Date()
      this.focusElapsedSeconds = 0
      this.chimeCount = 0
      const entry: HistoryEntry = {
        id: this.currentHistoryId,
        startedAt: this.startedAt.toISOString(),
        endedAt: null,
        focusMinutes: 0,
        breakMinutes: 0,
        chimeCount: 0,
        wasCompleted: false
      }
      await this.historyStore.append(entry)
    }

    this.clearTimers()
    this.phase = 'break'
    this.pendingPhase = null
    this.breakElapsedSeconds = 0
    this.endsAt = new Date(Date.now() + config.breakMinutes * 60 * 1000)

    this.scheduleTick()
    this.scheduleNextChime()
    this.emitStatus()
  }

  pause(): void {
    if (this.phase === 'idle' || this.phase === 'paused') {
      return
    }
    this.pausedPhase = this.phase
    this.phase = 'paused'
    this.clearTimers()
    this.emitStatus()
  }

  resume(): void {
    if (this.phase !== 'paused' || !this.pausedPhase) {
      return
    }
    this.phase = this.pausedPhase
    this.pausedPhase = null
    this.scheduleTick()
    this.scheduleNextChime()
    this.emitStatus()
  }

  async reset(): Promise<void> {
    this.clearTimers()
    await this.closeCurrentHistory(false)
    this.phase = 'idle'
    this.pendingPhase = null
    this.focusElapsedSeconds = 0
    this.breakElapsedSeconds = 0
    this.chimeCount = 0
    this.startedAt = null
    this.endsAt = null
    this.pausedPhase = null
    this.emitStatus()
  }

  async skipBreak(): Promise<void> {
    if (this.phase !== 'break') {
      return
    }
    this.breakElapsedSeconds = this.configStore.getCached().breakMinutes * 60
    await this.onBreakCompleted()
  }

  async handleConfigUpdated(config: AppConfig): Promise<void> {
    if (this.phase === 'focus') {
      this.endsAt = this.startedAt
        ? new Date(this.startedAt.getTime() + config.focusMinutes * 60 * 1000)
        : null
    }
    if (this.phase === 'break') {
      this.endsAt = new Date(Date.now() + (config.breakMinutes * 60 - this.breakElapsedSeconds) * 1000)
    }
    this.scheduleNextChime()
    this.emitStatus()
  }

  private scheduleTick(): void {
    this.clearTick()
    this.timers.tick = setInterval(() => this.onTick(), 1000)
  }

  private onTick(): void {
    const config = this.configStore.getCached()
    if (this.phase === 'focus') {
      this.focusElapsedSeconds += 1
      this.emitStatus()
      if (this.focusElapsedSeconds >= config.focusMinutes * 60) {
        void this.onFocusCompleted()
      }
    } else if (this.phase === 'break') {
      this.breakElapsedSeconds += 1
      this.emitStatus()
      if (this.breakElapsedSeconds >= config.breakMinutes * 60) {
        void this.onBreakCompleted()
      }
    }
  }

  private async onFocusCompleted(): Promise<void> {
    const config = this.configStore.getCached()
    await this.historyStore.update(this.ensureHistoryId(), {
      focusMinutes: Math.round(this.focusElapsedSeconds / 60)
    })

    if (config.autoCycle) {
      await this.startBreak()
    } else {
      this.clearTimers()
      this.phase = 'idle'
      this.pendingPhase = 'break'
      this.emitStatus()
    }
  }

  private async onBreakCompleted(): Promise<void> {
    const config = this.configStore.getCached()
    await this.historyStore.update(this.ensureHistoryId(), {
      breakMinutes: Math.round(this.breakElapsedSeconds / 60),
      chimeCount: this.chimeCount,
      endedAt: new Date().toISOString(),
      wasCompleted: true
    })
    this.clearTimers()
    this.phase = 'idle'
    this.pendingPhase = config.autoCycle ? null : 'focus'
    this.focusElapsedSeconds = 0
    this.breakElapsedSeconds = 0
    this.chimeCount = 0
    this.startedAt = null
    this.endsAt = null
    this.currentHistoryId = null
    if (config.autoCycle) {
      await this.startFocus()
      return
    }
    this.emitStatus()
  }

  private scheduleNextChime(): void {
    this.clearChime()
    const config = this.configStore.getCached()

    const shouldPlay =
      config.chimeMode === 'always-on' ||
      (config.chimeMode === 'focus-only' && this.phase === 'focus')

    if (!shouldPlay) {
      this.nextChimeAt = null
      this.emitStatus()
      return
    }

    if (this.phase === 'paused') {
      this.nextChimeAt = null
      return
    }

    if (this.phase === 'idle' && config.chimeMode !== 'always-on') {
      this.nextChimeAt = null
      return
    }

    const min = config.minIntervalMinutes * 60
    const max = config.maxIntervalMinutes * 60
    const randomSeconds = Math.floor(Math.random() * (max - min + 1)) + min

    this.nextChimeAt = Date.now() + randomSeconds * 1000
    this.timers.chime = setTimeout(() => this.triggerChime(), randomSeconds * 1000)
    this.emitStatus()
  }

  private triggerChime(): void {
    this.chimeCount += 1
    void this.historyStore.update(this.ensureHistoryId(), { chimeCount: this.chimeCount })
    this.nextChimeAt = null
    this.scheduleNextChime()
    this.emit('chime', this.getStatus())
  }

  private resumeFromPause(): void {
    this.phase = 'focus'
    this.pausedPhase = null
    this.scheduleTick()
    this.scheduleNextChime()
    this.emitStatus()
  }

  private calculateNextChimeSeconds(): number | null {
    if (!this.nextChimeAt) {
      return null
    }
    return Math.max(0, Math.round((this.nextChimeAt - Date.now()) / 1000))
  }

  private clearTimers(): void {
    this.clearTick()
    this.clearChime()
  }

  private clearTick(): void {
    if (this.timers.tick) {
      clearInterval(this.timers.tick)
      this.timers.tick = undefined
    }
  }

  private clearChime(): void {
    if (this.timers.chime) {
      clearTimeout(this.timers.chime)
      this.timers.chime = undefined
    }
    this.nextChimeAt = null
  }

  private emitStatus(): void {
    this.emit('status', this.getStatus())
  }

  private ensureHistoryId(): string {
    if (!this.currentHistoryId) {
      this.currentHistoryId = randomUUID()
      void this.historyStore.append({
        id: this.currentHistoryId,
        startedAt: new Date().toISOString(),
        endedAt: null,
        focusMinutes: 0,
        breakMinutes: 0,
        chimeCount: 0,
        wasCompleted: false
      })
    }
    return this.currentHistoryId
  }

  private async closeCurrentHistory(wasCompleted: boolean): Promise<void> {
    if (!this.currentHistoryId) return
    await this.historyStore.update(this.currentHistoryId, {
      focusMinutes: Math.round(this.focusElapsedSeconds / 60),
      breakMinutes: Math.round(this.breakElapsedSeconds / 60),
      chimeCount: this.chimeCount,
      endedAt: new Date().toISOString(),
      wasCompleted
    })
    this.currentHistoryId = null
  }
}
