import React, { useMemo, useState } from 'react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts'
import type { HistoryEntry } from '../../shared/types'
import { useAppState } from '../context/AppStateContext'

import './SettingsView.scss'

type TabKey = 'session' | 'audio' | 'history'

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'session', label: '会话设置' },
  { key: 'audio', label: '提示音' },
  { key: 'history', label: '历史统计' }
]

const MAX_HISTORY_ROWS = 12

const SettingsView: React.FC = () => {
  const {
    config,
    builtInSounds,
    updateConfig,
    playPreview,
    pickCustomSound,
    history,
    exportHistory,
    resetHistory,
    openPath
  } = useAppState()
  const [activeTab, setActiveTab] = useState<TabKey>('session')
  const [historyRange, setHistoryRange] = useState<7 | 30>(7)

  const stats = useMemo(() => computeHistoryStats(history, historyRange), [history, historyRange])

  if (!config) {
    return (
      <div className="settings">
        <p>正在载入配置...</p>
      </div>
    )
  }

  const handleNumberChange =
    (key: keyof typeof config) =>
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const value = Number(event.target.value)
      if (Number.isNaN(value)) return
      void updateConfig({ [key]: value } as Partial<typeof config>)
    }

  const handleToggle =
    (key: keyof typeof config) =>
    (event: React.ChangeEvent<HTMLInputElement>) => {
      void updateConfig({ [key]: event.target.checked } as Partial<typeof config>)
    }

  const handleModeChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    void updateConfig({ chimeMode: event.target.value as typeof config.chimeMode })
  }

  const handleSoundChange = (soundId: string) => {
    void updateConfig({ soundId })
  }

  const handleVolumeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = Number(event.target.value)
    if (Number.isNaN(value)) return
    void updateConfig({ volume: value })
  }

  const handleResetHistory = () => {
    void resetHistory()
  }

  const handleExportHistory = () => {
    void exportHistory().then((file) => {
      if (file) {
        void openPath(file)
      }
    })
  }

  const handleTrayDisplayChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    void updateConfig({ trayDisplayMode: event.target.value as typeof config.trayDisplayMode })
  }

  return (
    <div className="settings">
      <header className="settings__header">
        <h1>随机提示音专注</h1>
        <p className="settings__subtitle">配置专注节奏与提示音，查看历史表现</p>
      </header>

      <nav className="settings__tabs">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            className={tab.key === activeTab ? 'active' : ''}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <section className="settings__content">
        {activeTab === 'session' && (
          <div className="panel">
            <h2>专注节奏</h2>
            <div className="grid">
              <label>
                <span>专注时长 (分钟)</span>
                <input
                  type="number"
                  min={5}
                  value={config.focusMinutes}
                  onChange={handleNumberChange('focusMinutes')}
                />
              </label>
              <label>
                <span>休息时长 (分钟)</span>
                <input
                  type="number"
                  min={5}
                  value={config.breakMinutes}
                  onChange={handleNumberChange('breakMinutes')}
                />
              </label>
              <label>
                <span>随机间隔 — 最小 (分钟)</span>
                <input
                  type="number"
                  min={1}
                  value={config.minIntervalMinutes}
                  onChange={handleNumberChange('minIntervalMinutes')}
                />
              </label>
              <label>
                <span>随机间隔 — 最大 (分钟)</span>
                <input
                  type="number"
                  min={config.minIntervalMinutes}
                  value={config.maxIntervalMinutes}
                  onChange={handleNumberChange('maxIntervalMinutes')}
                />
              </label>
            </div>

            <div className="panel__row">
              <label>
                <span>提示音触发策略</span>
                <select value={config.chimeMode} onChange={handleModeChange}>
                  <option value="focus-only">专注时触发</option>
                  <option value="always-on">全程触发</option>
                </select>
              </label>
            </div>

            <div className="panel__toggles">
              <label>
                <input
                  type="checkbox"
                  checked={config.autoCycle}
                  onChange={handleToggle('autoCycle')}
                />
                <span>自动切换专注/休息</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={config.autoLaunch}
                  onChange={handleToggle('autoLaunch')}
                />
                <span>开机自启动</span>
              </label>
            </div>

            <div className="panel__row">
              <label>
                <span>状态栏显示</span>
                <select value={config.trayDisplayMode} onChange={handleTrayDisplayChange}>
                  <option value="time">剩余时间</option>
                  <option value="icon">仅图标</option>
                </select>
              </label>
            </div>
          </div>
        )}

        {activeTab === 'audio' && (
          <div className="panel">
            <h2>提示音选择</h2>
            <div className="panel__list">
              {Object.entries(builtInSounds).map(([id, sound]) => (
                <label key={id} className="sound-item">
                  <div>
                    <input
                      type="radio"
                      name="sound"
                      value={id}
                      checked={config.soundId === id}
                      onChange={() => handleSoundChange(id)}
                    />
                    <span>{sound.label}</span>
                  </div>
                  <button type="button" onClick={() => playPreview(id)}>
                    试听
                  </button>
                </label>
              ))}

              <label className="sound-item">
                <div>
                  <input
                    type="radio"
                    name="sound"
                    value="custom"
                    checked={config.soundId === 'custom'}
                    onChange={() => handleSoundChange('custom')}
                  />
                  <span>自定义音频</span>
                </div>
                <div className="sound-item__actions">
                  <button type="button" onClick={() => void pickCustomSound()}>
                    选择文件
                  </button>
                  <button
                    type="button"
                    disabled={!config.customSoundPath}
                    onClick={() =>
                      playPreview('custom', config.volume, config.customSoundPath ?? undefined)
                    }
                  >
                    试听
                  </button>
                </div>
              </label>
              {config.customSoundPath && (
                <p className="sound-item__path">{config.customSoundPath}</p>
              )}
            </div>

            <div className="panel__row">
              <label>
                <span>提示音音量：{Math.round(config.volume * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={config.volume}
                  onChange={handleVolumeChange}
                />
              </label>
            </div>
          </div>
        )}

        {activeTab === 'history' && (
          <div className="panel panel--history">
            <div className="history__header">
              <h2>历史表现</h2>
              <div className="history__range">
                <button
                  className={historyRange === 7 ? 'active' : ''}
                  onClick={() => setHistoryRange(7)}
                >
                  最近 7 天
                </button>
                <button
                  className={historyRange === 30 ? 'active' : ''}
                  onClick={() => setHistoryRange(30)}
                >
                  最近 30 天
                </button>
              </div>
            </div>

            <div className="history__summary">
              <div>
                <p>累计专注</p>
                <h3>{stats.totalFocusMinutes} 分钟</h3>
              </div>
              <div>
                <p>完成周期</p>
                <h3>{stats.completedCount}</h3>
              </div>
              <div>
                <p>平均每天</p>
                <h3>{stats.averagePerDay.toFixed(1)} 分钟</h3>
              </div>
            </div>

            <div className="history__chart">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={stats.daily}>
                  <XAxis dataKey="label" />
                  <YAxis hide />
                  <Tooltip
                    cursor={{ fill: 'rgba(31,111,235,0.1)' }}
                    formatter={(value: number) => [`${value} 分钟`, '专注']}
                  />
                  <Bar dataKey="minutes" fill="#1f6feb" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="history__table">
              <table>
                <thead>
                  <tr>
                    <th>开始时间</th>
                    <th>专注</th>
                    <th>休息</th>
                    <th>提示音</th>
                    <th>状态</th>
                  </tr>
                </thead>
                <tbody>
                  {(history ?? []).slice(0, MAX_HISTORY_ROWS).map((entry) => (
                    <tr key={entry.id}>
                      <td>{formatDate(entry.startedAt)}</td>
                      <td>{entry.focusMinutes} 分钟</td>
                      <td>{entry.breakMinutes} 分钟</td>
                      <td>{entry.chimeCount}</td>
                      <td>{entry.wasCompleted ? '完成' : '未完成'}</td>
                    </tr>
                  ))}
                  {history.length === 0 && (
                    <tr>
                      <td colSpan={5} className="history__empty">
                        暂无记录
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="history__actions">
              <button type="button" onClick={handleExportHistory}>
                导出 JSON
              </button>
              <button type="button" onClick={handleResetHistory}>
                清空历史
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

function formatDate(input: string) {
  const date = new Date(input)
  return date.toLocaleString()
}

function computeHistoryStats(entries: HistoryEntry[], range: 7 | 30) {
  const now = new Date()
  const cutoff = new Date(now)
  cutoff.setDate(cutoff.getDate() - range + 1)

  const filtered = entries.filter((entry) => {
    const start = new Date(entry.startedAt)
    return start >= cutoff
  })

  const totalFocusMinutes = filtered.reduce((acc, entry) => acc + entry.focusMinutes, 0)
  const completedCount = filtered.filter((entry) => entry.wasCompleted).length
  const averagePerDay = totalFocusMinutes / range

  const dailyMap = new Map<string, number>()
  for (let i = 0; i < range; i += 1) {
    const day = new Date(cutoff)
    day.setDate(cutoff.getDate() + i)
    const key = day.toISOString().slice(0, 10)
    dailyMap.set(key, 0)
  }

  for (const entry of filtered) {
    const key = entry.startedAt.slice(0, 10)
    dailyMap.set(key, (dailyMap.get(key) ?? 0) + entry.focusMinutes)
  }

  const daily = Array.from(dailyMap.entries()).map(([date, minutes]) => ({
    date,
    label: date.slice(5),
    minutes
  }))

  return {
    totalFocusMinutes,
    completedCount,
    averagePerDay,
    daily
  }
}

export default SettingsView
