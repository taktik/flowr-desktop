/* eslint-disable */

const { readdirSync, openSync, readSync, closeSync } = require('fs')
const { join, relative } = require('path')
const { Arch } = require('electron-builder')

// CPU type a Mach-O header names, and machine a PE header names, for each electron-builder arch.
const MACH_O_CPU = { x64: 0x01000007, arm64: 0x0100000c }
const PE_MACHINE = { x64: 0x8664, arm64: 0xaa64, ia32: 0x14c }
const MACH_O_64_MAGIC = 0xfeedfacf
const MACH_O_FAT_MAGIC = 0xcafebabe

function readHeader(file) {
  const fd = openSync(file, 'r')
  try {
    const header = Buffer.alloc(4096)
    const length = readSync(fd, header, 0, header.length, 0)
    return header.subarray(0, length)
  } finally {
    closeSync(fd)
  }
}

function describeBinary(header) {
  if (header.length >= 8 && header.readUInt32LE(0) === MACH_O_64_MAGIC) {
    return { platform: 'darwin', cpu: header.readUInt32LE(4) }
  }
  if (header.length >= 4 && header.readUInt32BE(0) === MACH_O_FAT_MAGIC) {
    return { platform: 'darwin', cpu: 'universal' }
  }
  if (header.length >= 64 && header.toString('latin1', 0, 2) === 'MZ') {
    const peOffset = header.readUInt32LE(0x3c)
    if (header.length >= peOffset + 6 && header.toString('latin1', peOffset, peOffset + 4) === 'PE\0\0') {
      return { platform: 'win32', cpu: header.readUInt16LE(peOffset + 4) }
    }
  }
  if (header.length >= 4 && header.toString('latin1', 0, 4) === '\x7fELF') {
    return { platform: 'linux', cpu: 'elf' }
  }
  return { platform: 'unknown', cpu: 'unknown' }
}

function findAddons(dir) {
  const found = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      found.push(...findAddons(path))
    } else if (entry.name.endsWith('.node') && /[\\/]build[\\/]Release$/.test(dir)) {
      found.push(path)
    }
  }
  return found
}

/**
 * electron-builder `afterPack` hook: fails the build when a native add-on compiled by
 * `npm install` (`build/Release/*.node`) doesn't match the package's platform and architecture.
 * npm compiles each add-on for the machine that installs, and `npmRebuild` is off, so a Windows
 * or macOS package built on another machine would otherwise ship add-ons that fail to load at
 * launch. Linux packages are skipped: node-window-manager and extract-file-icon load their
 * add-on on Windows and macOS only.
 */
module.exports = function checkNativeAddons({ appOutDir, electronPlatformName, arch, packager }) {
  if (electronPlatformName !== 'win32' && electronPlatformName !== 'darwin') return

  const archName = Arch[arch]
  const modulesDir = join(packager.getResourcesDir(appOutDir), 'app', 'node_modules')
  const wrong = []
  for (const addon of findAddons(modulesDir)) {
    const { platform, cpu } = describeBinary(readHeader(addon))
    const expectedCpu = platform === 'darwin' ? MACH_O_CPU[archName] : PE_MACHINE[archName]
    const cpuMatches = cpu === 'universal' || cpu === expectedCpu
    if (platform !== electronPlatformName || !cpuMatches) {
      wrong.push(`${relative(modulesDir, addon)} is built for ${platform} (cpu ${typeof cpu === 'number' ? '0x' + cpu.toString(16) : cpu})`)
    }
  }

  if (wrong.length > 0) {
    throw new Error(
      `The ${electronPlatformName}-${archName} package holds native add-ons built for another platform:\n` +
        wrong.map((line) => `  - ${line}`).join('\n') +
        `\nnpm install compiles them for the machine it runs on. Build this package on ${electronPlatformName} ${archName} ` +
        '(README § Build for Windows), or replace these files with ones built there.'
    )
  }
}
