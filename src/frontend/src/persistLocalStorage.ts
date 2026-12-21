import { closeSync, fsyncSync, openSync, readdirSync, watch, FSWatcher } from 'fs'
import { join } from 'path'
import { Session } from 'electron'
import { fsyncDirectorySync } from '../../common/jsonFile'
import { getLogger } from './logging/loggers'

const log = getLogger('Local storage')

// Chromium writes a flushed value within about a second; the final fsync covers a slower write.
const WRITE_WAIT_MS = 5000

function fsyncFilesSync(directory: string): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile()) continue
    try {
      // Windows can only flush a file opened for writing.
      const fd = openSync(join(directory, entry.name), 'r+')
      try {
        fsyncSync(fd)
      } finally {
        closeSync(fd)
      }
    } catch (e) {
      log.warn(`Could not flush ${entry.name} to disk`, e)
    }
  }
  fsyncDirectorySync(directory)
}

function fsyncStorageSync(directory: string): void {
  try {
    fsyncFilesSync(directory)
  } catch (e) {
    log.warn('Could not flush local storage to disk', e)
  }
}

/**
 * Put the session's localStorage on disk now. Chromium hands its writes to the OS without fsync,
 * and Linux keeps them in memory for up to 30 s, so a power cut in that time loses them.
 */
export function persistLocalStorage(session: Session): void {
  if (!session.storagePath) {
    return
  }
  const directory = join(session.storagePath, 'Local Storage', 'leveldb')
  let watcher: FSWatcher | undefined
  try {
    watcher = watch(directory, () => fsyncStorageSync(directory))
  } catch (e) {
    log.warn('Could not watch local storage, it is flushed after a delay only', e)
  }
  session.flushStorageData()
  setTimeout(() => {
    watcher?.close()
    fsyncStorageSync(directory)
  }, WRITE_WAIT_MS)
}
