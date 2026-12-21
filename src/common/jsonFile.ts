import { closeSync, copyFileSync, fsyncSync, openSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { dirname } from 'path'

interface JsonFileLogger {
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
}

// 9 attempts wait 1.8 s in total: Windows Defender was seen holding a file for about 1 s at boot.
const TRANSIENT_ERROR_ATTEMPTS = 9
const TRANSIENT_ERROR_RETRY_DELAY_MS = 50

function backupPathOf(filePath: string): string {
  return `${filePath}.bak`
}

function corruptCopyPathOf(filePath: string): string {
  return `${filePath}.corrupt`
}

function isMissingFileError(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

// Windows refuses an open, a read, a copy or a rename with EPERM, EBUSY or EACCES while an antivirus or the indexer holds the file open.
function retryTransientErrorsSync<R>(operation: () => R): R {
  for (let attempt = 1; ; attempt++) {
    try {
      return operation()
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      const isTransient = code === 'EPERM' || code === 'EBUSY' || code === 'EACCES'
      if (!isTransient || attempt >= TRANSIENT_ERROR_ATTEMPTS) {
        throw error
      }
      sleepSync(TRANSIENT_ERROR_RETRY_DELAY_MS * attempt)
    }
  }
}

// Makes the rename itself durable on Linux and macOS; Windows cannot open a directory for fsync.
export function fsyncDirectorySync(directory: string): void {
  if (process.platform === 'win32') {
    return
  }
  try {
    const fd = openSync(directory, 'r')
    try {
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
  } catch {
    // The file content is already safe; only the rename may be replayed after a crash.
  }
}

/**
 * Replace a file so that a power cut leaves either its old or its new content, never an empty
 * or zero-filled file: the content goes to a temporary file, is flushed to disk, then renamed over the target.
 */
export function writeFileAtomicSync(filePath: string, content: string): void {
  const tempPath = `${filePath}.tmp`
  const fd = retryTransientErrorsSync(() => openSync(tempPath, 'w'))
  try {
    writeFileSync(fd, content, 'utf8')
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  retryTransientErrorsSync(() => renameSync(tempPath, filePath))
  fsyncDirectorySync(dirname(filePath))
}

/** Write a file atomically, then keep the same content as its `.bak` copy. */
export function writeFileWithBackupSync(filePath: string, content: string, logger: JsonFileLogger): void {
  writeFileAtomicSync(filePath, content)
  refreshBackupSync(filePath, content, logger)
}

function describeFile(filePath: string): string {
  try {
    const content = readFileSync(filePath)
    const isAllZeroes = content.length > 0 && content.every(byte => byte === 0)
    return `size=${content.length} allZeroes=${String(isAllZeroes)} head=${content.slice(0, 32).toString('hex')}`
  } catch (e) {
    return `size=unknown (${String(e)})`
  }
}

type JsonObjectGuard<T> = (value: object) => value is T & object

function isPlainObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseJsonObject<T>(content: string, isExpectedShape: JsonObjectGuard<T> | undefined): T {
  const parsed: unknown = JSON.parse(content)
  if (!isPlainObject(parsed)) {
    throw new Error(`expected a JSON object, got ${content.slice(0, 200)}`)
  }
  if (isExpectedShape && !isExpectedShape(parsed)) {
    throw new Error(`unexpected content ${content.slice(0, 200)}`)
  }
  return parsed as T
}

function readBackupSync<T>(
  filePath: string,
  logger: JsonFileLogger,
  isExpectedShape: JsonObjectGuard<T> | undefined,
  { restore }: { restore: boolean },
): T | undefined {
  const backupPath = backupPathOf(filePath)
  let backupContent: string
  let data: T
  try {
    backupContent = retryTransientErrorsSync(() => readFileSync(backupPath, 'utf8'))
    data = parseJsonObject<T>(backupContent, isExpectedShape)
  } catch (error) {
    if (!isMissingFileError(error)) {
      logger.error(`Could not read backup ${backupPath} either. ${describeFile(backupPath)}`, error)
    }
    return undefined
  }
  if (!restore) {
    logger.warn(`Using the last readable copy ${backupPath} of ${filePath}`)
    return data
  }
  try {
    writeFileAtomicSync(filePath, backupContent)
    logger.warn(`Restored ${filePath} from its last readable copy ${backupPath}`)
  } catch (error) {
    logger.error(`Read ${filePath} from its last readable copy ${backupPath} but could not write it back`, error)
  }
  return data
}

function keepCorruptCopySync(filePath: string, logger: JsonFileLogger): void {
  try {
    retryTransientErrorsSync(() => copyFileSync(filePath, corruptCopyPathOf(filePath)))
  } catch (error) {
    logger.error(`Could not keep a copy of unreadable ${filePath}`, error)
  }
}

/**
 * Read a JSON object file. When it exists but cannot be read, keep a `.corrupt` copy of it for diagnosis
 * and fall back to its `.bak` copy, which every successful read and every `writeFileWithBackupSync` refreshes.
 * A file that `isExpectedShape` rejects counts as unreadable.
 * Returns undefined when the file is missing, or unreadable without a readable backup.
 */
export function readJsonObjectSync<T>(
  filePath: string,
  logger: JsonFileLogger,
  isExpectedShape?: JsonObjectGuard<T>,
): T | undefined {
  let content: string
  try {
    content = retryTransientErrorsSync(() => readFileSync(filePath, 'utf8'))
  } catch (error) {
    if (isMissingFileError(error)) {
      return undefined
    }
    logger.error(`Could not read ${filePath}. ${describeFile(filePath)}`, error)
    // The file may only be locked, so it is left in place rather than replaced by its backup.
    return readBackupSync<T>(filePath, logger, isExpectedShape, { restore: false })
  }

  try {
    const data = parseJsonObject<T>(content, isExpectedShape)
    refreshBackupSync(filePath, content, logger)
    return data
  } catch (error) {
    logger.error(`Could not parse ${filePath}. ${describeFile(filePath)}`, error)
    keepCorruptCopySync(filePath, logger)
    return readBackupSync<T>(filePath, logger, isExpectedShape, { restore: true })
  }
}

function isBackupUpToDate(backupPath: string, content: string): boolean {
  try {
    return readFileSync(backupPath, 'utf8') === content
  } catch {
    return false
  }
}

function refreshBackupSync(filePath: string, content: string, logger: JsonFileLogger): void {
  const backupPath = backupPathOf(filePath)
  if (isBackupUpToDate(backupPath, content)) {
    return
  }
  try {
    writeFileAtomicSync(backupPath, content)
  } catch (error) {
    logger.error(`Could not back up ${filePath}`, error)
  }
}
