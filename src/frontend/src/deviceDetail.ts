import { existsSync } from 'fs-extra'
import * as log from 'electron-log'
import cryptoRandomString = require('crypto-random-string')
import { networkEverywhere } from 'network-everywhere'
import { readJsonObjectSync, writeFileAtomicSync } from '../../common/jsonFile'

export type DeviceDetail = { uuid: string }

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
    const deviceDetail = readJsonObjectSync<DeviceDetail>(this.deviceDetailPath, log)
    if (!deviceDetail) {
      throw new Error(`Device detail file ${this.deviceDetailPath} is unreadable and has no readable backup`)
    }
    this.deviceDetail = deviceDetail
    return deviceDetail
  }
}
