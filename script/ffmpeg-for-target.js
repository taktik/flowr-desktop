/* eslint-disable */

const { execFileSync } = require('child_process')
const { rmSync } = require('fs')
const { join } = require('path')
const { Arch } = require('electron-builder')

// ffmpeg-static names 32-bit ARM `arm`, where electron-builder says `armv7l`.
const FFMPEG_ARCH = { armv7l: 'arm' }

/**
 * electron-builder `afterPack` hook: replaces the ffmpeg binary in the packaged app with the
 * one for the package's platform and architecture. ffmpeg-static downloads a single binary, for
 * the machine that ran `npm install`, so a build for another platform or architecture would
 * otherwise ship this machine's binary.
 */
module.exports = function placeFfmpegForTarget({ appOutDir, electronPlatformName, arch, packager }) {
  const ffmpegDir = join(packager.getResourcesDir(appOutDir), 'app', 'node_modules', 'ffmpeg-static')
  for (const file of ['ffmpeg', 'ffmpeg.exe', 'ffmpeg.README', 'ffmpeg.LICENSE']) {
    rmSync(join(ffmpegDir, file), { force: true })
  }
  const archName = Arch[arch]
  execFileSync(process.execPath, [join(ffmpegDir, 'install.js')], {
    cwd: ffmpegDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      npm_config_platform: electronPlatformName,
      npm_config_arch: FFMPEG_ARCH[archName] ?? archName
    }
  })
}
