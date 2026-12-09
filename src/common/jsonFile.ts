import { closeSync, copyFileSync, fsyncSync, openSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { dirname } from 'path'

export interface JsonFileLogger {
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
}

const TRANSIENT_ERROR_ATTEMPTS = 5
const TRANSIENT_ERROR_RETRY_DELAY_MS = 50

export function backupPathOf(filePath: string): string {
  return `${filePath}.bak`
}

export function corruptCopyPathOf(filePath: string): string {
  return `${filePath}.corrupt`
}

function isMissingFileError(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

// Windows refuses a read or a rename with EPERM, EBUSY or EACCES while an antivirus or the indexer holds the file open.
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
function fsyncDirectorySync(directory: string): void {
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
  const fd = openSync(tempPath, 'w')
  try {
    writeFileSync(fd, content, 'utf8')
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  retryTransientErrorsSync(() => renameSync(tempPath, filePath))
  fsyncDirectorySync(dirname(filePath))
}

/**
 * Write a file atomically, first keeping `previousContent`, the version it replaces, as its `.bak` copy.
 * Pass undefined when no readable previous version is known.
 */
export function writeFileWithBackupSync(
  filePath: string,
  content: string,
  previousContent: string | undefined,
  logger: JsonFileLogger,
): void {
  if (previousContent !== undefined && previousContent !== content) {
    refreshBackupSync(filePath, previousContent, logger)
  }
  writeFileAtomicSync(filePath, content)
}

export function describeFile(filePath: string): string {
  try {
    const content = readFileSync(filePath)
    const isAllZeroes = content.length > 0 && content.every(byte => byte === 0)
    return `size=${content.length} allZeroes=${String(isAllZeroes)} head=${content.slice(0, 32).toString('hex')}`
  } catch (e) {
    return `size=unknown (${String(e)})`
  }
}

function parseJsonObject<T>(content: string): T {
  const parsed = JSON.parse(content) as T
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`expected a JSON object, got ${Array.isArray(parsed) ? 'an array' : String(parsed)}`)
  }
  return parsed
}

function readBackupSync<T>(filePath: string, logger: JsonFileLogger): T | undefined {
  const backupPath = backupPathOf(filePath)
  try {
    const backupContent = readFileSync(backupPath, 'utf8')
    const data = parseJsonObject<T>(backupContent)
    writeFileAtomicSync(filePath, backupContent)
    logger.warn(`Restored ${filePath} from its last readable copy ${backupPath}`)
    return data
  } catch (error) {
    if (!isMissingFileError(error)) {
      logger.error(`Could not read backup ${backupPath} either. ${describeFile(backupPath)}`, error)
    }
    return undefined
  }
}

function keepCorruptCopySync(filePath: string, logger: JsonFileLogger): void {
  try {
    copyFileSync(filePath, corruptCopyPathOf(filePath))
  } catch (error) {
    logger.error(`Could not keep a copy of unreadable ${filePath}`, error)
  }
}

/**
 * Read a JSON object file. When it exists but cannot be read, keep a `.corrupt` copy of it for diagnosis
 * and fall back to its `.bak` copy, which every successful read and every `writeFileWithBackupSync` refreshes.
 * Returns undefined when the file is missing, or unreadable without a readable backup.
 */
export function readJsonObjectSync<T>(filePath: string, logger: JsonFileLogger): T | undefined {
  let content: string
  try {
    content = retryTransientErrorsSync(() => readFileSync(filePath, 'utf8'))
  } catch (error) {
    if (isMissingFileError(error)) {
      return undefined
    }
    logger.error(`Could not read ${filePath}. ${describeFile(filePath)}`, error)
    return readBackupSync<T>(filePath, logger)
  }

  try {
    const data = parseJsonObject<T>(content)
    refreshBackupSync(filePath, content, logger)
    return data
  } catch (error) {
    logger.error(`Could not parse ${filePath}. ${describeFile(filePath)}`, error)
    keepCorruptCopySync(filePath, logger)
    return readBackupSync<T>(filePath, logger)
  }
}

function refreshBackupSync(filePath: string, content: string, logger: JsonFileLogger): void {
  try {
    writeFileAtomicSync(backupPathOf(filePath), content)
  } catch (error) {
    logger.error(`Could not back up ${filePath}`, error)
  }
}
