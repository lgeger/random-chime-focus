import { app } from 'electron'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { HistoryEntry } from '../../shared/types'

const HISTORY_FILE_NAME = 'history.json'

interface HistoryFile {
  entries: HistoryEntry[]
}

export class HistoryStore {
  private filePath: string | null = null
  private cache: HistoryEntry[] = []

  async load(): Promise<HistoryEntry[]> {
    const baseDir = app.getPath('userData')
    if (!this.filePath) {
      this.filePath = join(baseDir, HISTORY_FILE_NAME)
    }

    if (!existsSync(this.filePath)) {
      await mkdir(baseDir, { recursive: true })
      await this.persist()
      return this.cache
    }

    try {
      const raw = await readFile(this.filePath, 'utf-8')
      const parsed = JSON.parse(raw) as HistoryFile
      this.cache = parsed.entries ?? []
      return this.cache
    } catch (error) {
      console.error('[HistoryStore] failed to load, resetting file', error)
      this.cache = []
      await this.persist()
      return this.cache
    }
  }

  getCached(): HistoryEntry[] {
    return [...this.cache]
  }

  async append(entry: HistoryEntry): Promise<void> {
    this.cache.unshift(entry)
    await this.persist()
  }

  async update(id: string, update: Partial<HistoryEntry>): Promise<HistoryEntry | null> {
    const idx = this.cache.findIndex((entry) => entry.id === id)
    if (idx === -1) return null
    this.cache[idx] = { ...this.cache[idx], ...update }
    await this.persist()
    return this.cache[idx]
  }

  async reset(): Promise<void> {
    this.cache = []
    await this.persist()
  }

  private async persist(): Promise<void> {
    if (!this.filePath) {
      this.filePath = join(app.getPath('userData'), HISTORY_FILE_NAME)
    }
    const payload: HistoryFile = { entries: this.cache }
    await writeFile(this.filePath, JSON.stringify(payload, null, 2), 'utf-8')
  }
}
