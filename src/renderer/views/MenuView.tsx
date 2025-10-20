import React, { useLayoutEffect, useMemo } from 'react'
import { useAppState } from '../context/AppStateContext'
import type { SessionStatus } from '../../shared/types'

import './MenuView.scss'

const formatDuration = (seconds: number) => {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

const getPhaseLabel = (status: SessionStatus | null) => {
  switch (status?.phase) {
    case 'focus':
      return '专注中'
    case 'break':
      return '休息中'
    case 'paused':
      return '已暂停'
    default:
      return '待开始'
  }
}

const MenuView: React.FC = () => {
  const { status, config, runCommand, openSettings } = useAppState()

  const effectivePhase = useMemo(() => {
    if (!status) return 'idle'
    if (status.phase !== 'paused') return status.phase
    if (status.focusElapsedSeconds > 0 && status.focusElapsedSeconds < status.totalFocusSeconds) {
      return 'focus'
    }
    if (status.breakElapsedSeconds > 0 && status.breakElapsedSeconds < status.totalBreakSeconds) {
      return 'break'
    }
    if (status.pendingPhase) {
      return status.pendingPhase
    }
    return 'idle'
  }, [status])

  const info = useMemo(() => {
    if (!status) {
      return {
        remainingSeconds: 0,
        totalSeconds: 1,
        chimeCountdown: null as number | null
      }
    }

    if (effectivePhase === 'focus') {
      return {
        remainingSeconds: Math.max(status.totalFocusSeconds - status.focusElapsedSeconds, 0),
        totalSeconds: status.totalFocusSeconds,
        chimeCountdown: status.nextChimeInSeconds
      }
    }
    if (effectivePhase === 'break') {
      return {
        remainingSeconds: Math.max(status.totalBreakSeconds - status.breakElapsedSeconds, 0),
        totalSeconds: status.totalBreakSeconds,
        chimeCountdown: status.nextChimeInSeconds
      }
    }
    return {
      remainingSeconds: status.config.focusMinutes * 60,
      totalSeconds: status.config.focusMinutes * 60,
      chimeCountdown: status.nextChimeInSeconds
    }
  }, [effectivePhase, status])

  const progress = useMemo(() => {
    if (!status) return 0
    if (effectivePhase === 'focus') {
      return Math.min(1, status.focusElapsedSeconds / Math.max(status.totalFocusSeconds, 1))
    }
    if (effectivePhase === 'break') {
      return Math.min(1, status.breakElapsedSeconds / Math.max(status.totalBreakSeconds, 1))
    }
    return 0
  }, [effectivePhase, status])

  const canStartFocus = status?.phase === 'idle' || status?.pendingPhase === 'focus'
  const canStartBreak = status?.pendingPhase === 'break' || status?.phase === 'break'
  const showResume = status?.phase === 'paused'
  const showPause = status?.phase === 'focus' || status?.phase === 'break'

  async function handleStartFocus() {
    await runCommand('start-focus')
  }

  async function handleStartBreak() {
    await runCommand('start-break')
  }

  async function handlePauseResume() {
    if (status?.phase === 'paused') {
      await runCommand('resume')
    } else {
      await runCommand('pause')
    }
  }

  async function handleReset() {
    await runCommand('reset')
  }

  async function handleSkipBreak() {
    await runCommand('skip-break')
  }

  const chimeLabel =
    status?.nextChimeInSeconds != null ? formatDuration(Math.max(status.nextChimeInSeconds, 0)) : '—'

  useLayoutEffect(() => {
    if (!window.api?.ui.resizeMenu) {
      return
    }
    let frame = 0
    const sendHeight = () => {
      frame = window.requestAnimationFrame(() => {
        const height = document.documentElement.scrollHeight
        void window.api?.ui.resizeMenu?.(height)
      })
    }
    sendHeight()
    const observer = new ResizeObserver(() => sendHeight())
    observer.observe(document.body)
    window.addEventListener('resize', sendHeight)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', sendHeight)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <div className="menu-view">
      <header className="menu-view__header">
        <div>
          <p className="menu-view__phase">{getPhaseLabel(status ?? null)}</p>
          <h1 className="menu-view__timer">{formatDuration(Math.round(info.remainingSeconds))}</h1>
        </div>
        <div className="menu-view__meta">
          <p>下次提示：{chimeLabel}</p>
          <p>累计：{status?.chimeCount ?? 0}</p>
        </div>
      </header>

      <div className="menu-view__progress">
        <div className="menu-view__progress-bar">
          <div className="menu-view__progress-fill" style={{ width: `${progress * 100}%` }} />
        </div>
        <div className="menu-view__details">
          <p>
            专注时长：{config?.focusMinutes ?? '--'} 分钟 · 休息：{config?.breakMinutes ?? '--'} 分钟
          </p>
          <p>
            随机间隔：{config?.minIntervalMinutes ?? '--'} — {config?.maxIntervalMinutes ?? '--'} 分钟
          </p>
          <p>提示模式：{config?.chimeMode === 'focus-only' ? '专注期' : '全程'}</p>
          {status?.pendingPhase && (
            <p>下一阶段：{status.pendingPhase === 'break' ? '休息' : '专注'}</p>
          )}
        </div>
      </div>

      <div className="menu-view__actions">
        <button onClick={handleStartFocus} disabled={!canStartFocus}>
          开始专注
        </button>
        <button onClick={handleStartBreak} disabled={!canStartBreak}>
          开始休息
        </button>
        {showPause && (
          <button onClick={handlePauseResume}>{status?.phase === 'paused' ? '继续' : '暂停'}</button>
        )}
        {showResume && (
          <button onClick={handlePauseResume}>{status?.phase === 'paused' ? '继续' : '暂停'}</button>
        )}
        <button onClick={handleReset}>重置</button>
        <button onClick={handleSkipBreak} disabled={status?.phase !== 'break'}>
          跳过休息
        </button>
      </div>

      <footer className="menu-view__footer">
        <button className="menu-view__settings" onClick={openSettings}>
          打开设置
        </button>
      </footer>
    </div>
  )
}

export default MenuView
