import { ensureDirSync, existsSync } from 'fs-extra'
import { dirname, join } from 'path'
import * as deepExtend from 'deep-extend'
import * as log from 'electron-log'
import { DEFAULT_FRONTEND_STORE } from '..'
import { IFlowrStore } from './interfaces/flowrStore'
import { readJsonObjectSync, writeFileAtomicSync, writeFileWithBackupSync } from '../../common/jsonFile'

export function initConfigData(configPath: string, previousData: IFlowrStore | null): void {
  const storedData = existsSync(configPath)
    ? readJsonObjectSync<IFlowrStore>(configPath, log)
    : previousData
  if (storedData === undefined) {
    log.error(`Config ${configPath} is unreadable and has no readable backup, it is reset to its default values`)
  }
  try {
    const updatedData = deepExtend({}, DEFAULT_FRONTEND_STORE, storedData)
    ensureDirSync(dirname(configPath))
    writeFileAtomicSync(configPath, JSON.stringify(updatedData))
  } catch (e) {
    log.error('Failed to initialize store', e)
  }
}

interface StoreInitilizer<T> {
  defaults?: T
  resolver?(stored: T | undefined): T
}

interface StoreOptions<T> extends StoreInitilizer<T> {
  configName: string
}

export interface Store<T extends Record<string, any>> {
  path: string
  data: T
  get<K extends keyof T>(key: K): T[K]
  set<K extends keyof T>(key: K, val: T[K]): void
  bulkSet(data: Partial<T>): void
  reset(data: T): void
  persist(): void
}

/**
 * Manage data persistance
 * @param {String} storeDir name of the folder containing this store
 * @param {Object} opts default values to use if store is empty
 * @param {String} opts.configName name of the file containing this store
 * @param {Object} opts.defaults default values to use if store is empty
 */
class StoreImpl<T> implements Store<T> {
  path: string
  data: T
  private lastPersistedContent: string | undefined

  constructor(storeDir: string, public opts: StoreOptions<T>) {
    this.path = join(storeDir, opts.configName)
    this.data = parseDataFile(this.path, opts)
    ensureDirSync(storeDir)
    this.persist()
  }

  // This will just return the property on the `data` object
  get<K extends keyof T>(key: K): T[K] {
    return this.data[key] || this.opts.defaults?.[key]
  }

  // ...and this will set it
  set<K extends keyof T>(key: K, val: T[K]) {
    this.data[key] = val
    this.persist()
  }

  bulkSet(data: Partial<T>) {
    this.data = { ...this.data, ...data }
    this.persist()
  }

  reset(data: T) {
    this.data = data
    this.persist()
  }

  persist() {
    // Wait, I thought using the node.js' synchronous APIs was bad form?
    // We're not writing a server so there's not nearly the same IO demand on the process
    // Also if we used an async API and our app was quit before the asynchronous write had a chance to complete,
    // we might lose that data.
    const content = JSON.stringify(this.data, null, 2)
    try {
      writeFileWithBackupSync(this.path, content, this.lastPersistedContent, log)
      this.lastPersistedContent = content
    } catch (e) {
      log.error('Error persisting store', e)
    }
  }
}

function parseDataFile<T>(filePath: string, { defaults, resolver }: StoreInitilizer<T>): T {
  const data = readJsonObjectSync<T>(filePath, log) ?? defaults
  return resolver?.(data) ?? data
}

export class StoreManager {
  path: string

  constructor(root: string) {
    this.path = root
  }

  exists(namespace: string): boolean {
    const storePath = join(this.path, `${namespace}.json`)
    return existsSync(storePath)
  }

  createStore<T>(namespace = 'default', initializer: StoreInitilizer<T> = {}): Store<T> {
    const configName = `${namespace}.json`
    return new StoreImpl(this.path, { configName, ...initializer })
  }
}
