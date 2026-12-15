import { copyFileSync, existsSync, readFileSync } from 'fs-extra'
import * as log from 'electron-log'
import cryptoRandomString = require('crypto-random-string')
import { networkEverywhere } from 'network-everywhere'
import { readJsonObjectSync, writeFileAtomicSync } from '../../common/jsonFile'

export type DeviceDetail = { uuid: string }

function isDeviceDetail(value: object): value is DeviceDetail {
  const uuid: unknown = Reflect.get(value, 'uuid')
  return typeof uuid === 'string' && uuid.length > 0
}

function parseDeviceDetail(content: string): DeviceDetail | undefined {
  try {
    const parsed: unknown = JSON.parse(content)
    return typeof parsed === 'object' && parsed !== null && isDeviceDetail(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

export class DeviceDetailHelper {
  private deviceDetail: DeviceDetail | undefined

  constructor(private deviceDetailPath: string) {
  }
  private async createDeviceDetailFile(): Promise<void> {
    let mac = ''
    try {
      const activeInterface = await networkEverywhere.getActiveInterface()
      mac = activeInterface.mac
    } catch (err) {
      console.warn(err)
    }
    const randomString = cryptoRandomString({ length: 4 })
    const uuid = `desktop-client-${randomString}-${mac}`
    writeFileAtomicSync(this.deviceDetailPath, JSON.stringify({ uuid }))
  }
  public async getDeviceDetails(): Promise<DeviceDetail> {
    if (this.deviceDetail) {
      return this.deviceDetail
    }
    if (!existsSync(this.deviceDetailPath)) {
      await this.createDeviceDetailFile()
    }
    const deviceDetail = readJsonObjectSync(this.deviceDetailPath, log, isDeviceDetail)
      ?? await this.replaceCorruptDeviceDetail()
    this.deviceDetail = deviceDetail
    return deviceDetail
  }

  private async replaceCorruptDeviceDetail(): Promise<DeviceDetail> {
    // Throws while the file is still locked, so the next call tries again rather than replacing a valid uuid.
    const content = readFileSync(this.deviceDetailPath, 'utf8')
    // The lock may have lifted since readJsonObjectSync gave up.
    const unlockedDeviceDetail = parseDeviceDetail(content)
    if (unlockedDeviceDetail) {
      return unlockedDeviceDetail
    }
    copyFileSync(this.deviceDetailPath, `${this.deviceDetailPath}.corrupt`)
    log.error(`Device detail file ${this.deviceDetailPath} is corrupt and has no readable backup, a new device uuid is created`)
    await this.createDeviceDetailFile()
    const deviceDetail = readJsonObjectSync(this.deviceDetailPath, log, isDeviceDetail)
    if (!deviceDetail) {
      throw new Error(`Device detail file ${this.deviceDetailPath} could not be recreated`)
    }
    return deviceDetail
  }
}
