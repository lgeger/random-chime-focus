import { app } from 'electron'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_CONFIG } from '../../shared/defaults'
import { AppConfig } from '../../shared/types'

const CONFIG_FILE_NAME = 'config.json'

export class ConfigStore {
  private filePath: string | null = null
  private cache: AppConfig | null = null

  async load(): Promise<AppConfig> {
    const baseDir = app.getPath('userData')
    if (!this.filePath) {
      this.filePath = join(baseDir, CONFIG_FILE_NAME)
    }

    if (!existsSync(this.filePath)) {
      await mkdir(baseDir, { recursive: true })
      await writeFile(this.filePath, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf-8')
      this.cache = { ...DEFAULT_CONFIG }
      return this.cache
    }

    try {
      const raw = await readFile(this.filePath, 'utf-8')
      const parsed = JSON.parse(raw) as AppConfig
      this.cache = this.applyValidation(parsed)
      await this.save(this.cache)
      return this.cache
    } catch (error) {
      console.error('[ConfigStore] failed to load config, using defaults', error)
      this.cache = { ...DEFAULT_CONFIG }
      await this.save(this.cache)
      return this.cache
    }
  }

  getCached(): AppConfig {
    if (!this.cache) {
      throw new Error('Config not loaded yet')
    }
    return this.cache
  }

  async save(next: AppConfig): Promise<void> {
    if (!this.filePath) {
      this.filePath = join(app.getPath('userData'), CONFIG_FILE_NAME)
    }
    this.cache = this.applyValidation(next)
    await writeFile(this.filePath, JSON.stringify(this.cache, null, 2), 'utf-8')
  }

  private applyValidation(config: AppConfig): AppConfig {
    const next = { ...DEFAULT_CONFIG, ...config }

    if (next.minIntervalMinutes < 1) next.minIntervalMinutes = 1
    if (next.maxIntervalMinutes < next.minIntervalMinutes) {
      next.maxIntervalMinutes = next.minIntervalMinutes
    }
    if (next.focusMinutes < 5) next.focusMinutes = 5
    if (next.breakMinutes < 5) next.breakMinutes = 5
    if (next.volume < 0) next.volume = 0
    if (next.volume > 1) next.volume = 1
    if (!['time', 'icon'].includes(next.trayDisplayMode)) {
      next.trayDisplayMode = DEFAULT_CONFIG.trayDisplayMode
    }

    return next
  }
}
