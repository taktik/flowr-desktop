import { closeSync, fsyncSync, openSync, readdirSync, watch, FSWatcher } from 'fs'
import { join } from 'path'
import { Session } from 'electron'
import { fsyncDirectorySync } from '../../common/jsonFile'
import { getLogger } from './logging/loggers'

const log = getLogger('Local storage')

// Chromium writes a flushed value within about a second; watching longer covers a slower write.
const WRITE_WAIT_MS = 5000
// One LevelDB write changes several files in a row: one flush covers them all.
const SYNC_BATCH_MS = 100
// LevelDB's lock file holds no data, and Windows refuses to open it while Chromium holds it.
const LOCK_FILE = 'LOCK'

type Persisting = {
  directory: string
  changedFiles: Set<string>
  // Set when the changed files are unknown: the watcher failed, or an event named no file.
  isAnyFileChanged: boolean
  watcher?: FSWatcher
  syncTimer?: NodeJS.Timeout
  stopTimer: NodeJS.Timeout
}

let persisting: Persisting | undefined

function isFileGone(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

function fsyncFileSync(path: string): void {
  // Windows can only flush a file opened for writing.
  const fd = openSync(path, 'r+')
  try {
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}

function fsyncChangedFilesSync(state: Persisting): void {
  const { directory } = state
  try {
    const names = state.isAnyFileChanged
      ? readdirSync(directory, { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.name)
      : [...state.changedFiles]
    state.changedFiles.clear()
    state.isAnyFileChanged = false
    for (const name of names) {
      if (name === LOCK_FILE) continue
      try {
        fsyncFileSync(join(directory, name))
      } catch (e) {
        // LevelDB deletes the files it has merged into others.
        if (!isFileGone(e)) {
          log.warn(`Could not flush ${name} to disk`, e)
        }
      }
    }
    fsyncDirectorySync(directory)
  } catch (e) {
    log.warn('Could not flush local storage to disk', e)
  }
}

function scheduleSync(state: Persisting): void {
  state.syncTimer ??= setTimeout(() => {
    state.syncTimer = undefined
    fsyncChangedFilesSync(state)
  }, SYNC_BATCH_MS)
}

function stopPersisting(state: Persisting): void {
  state.watcher?.close()
  clearTimeout(state.syncTimer)
  fsyncChangedFilesSync(state)
  persisting = undefined
}

function startPersisting(directory: string): Persisting {
  const state: Persisting = {
    directory,
    changedFiles: new Set(),
    isAnyFileChanged: false,
    stopTimer: setTimeout(() => stopPersisting(state), WRITE_WAIT_MS),
  }
  try {
    state.watcher = watch(directory, (_, filename) => {
      if (filename) {
        state.changedFiles.add(filename)
      } else {
        state.isAnyFileChanged = true
      }
      scheduleSync(state)
    })
    state.watcher.on('error', e => {
      log.warn('Stopped watching local storage, it is flushed after a delay only', e)
      state.watcher?.close()
      state.watcher = undefined
      state.isAnyFileChanged = true
    })
  } catch (e) {
    log.warn('Could not watch local storage, it is flushed after a delay only', e)
    state.isAnyFileChanged = true
  }
  return state
}

/**
 * Put the session's localStorage on disk now. Chromium hands its writes to the OS without fsync,
 * and Linux keeps them in memory for up to 30 s, so a power cut in that time loses them.
 */
export function persistLocalStorage(session: Session): void {
  if (!session.storagePath) {
    return
  }
  if (persisting) {
    persisting.stopTimer.refresh()
  } else {
    persisting = startPersisting(join(session.storagePath, 'Local Storage', 'leveldb'))
  }
  session.flushStorageData()
}
