import { BrowserWindow, ipcMain, IpcMainEvent } from 'electron'
import { keyboard } from './keyboardController'
import { ToggleKeyboardOptions, VirtualKeyboardEvent } from './events'

// tslint:disable-next-line: function-name
export function KeyboardMixin<T extends new (...args: any[]) => BrowserWindow>(baseWindow: T): T {
  return class extends baseWindow {
    constructor(...args: any[]) {
      super(...args)

      const isFromThisWindow = (e: IpcMainEvent): boolean =>
        e.sender === this.webContents || e.sender === this.getBrowserView()?.webContents

      const ipcEvents = {
        [VirtualKeyboardEvent.OPEN]: (e: IpcMainEvent) => {
          if (
            isFromThisWindow(e) &&
            keyboard.isEnabled &&
            this.isFocused()
          ) {
            keyboard.open(this)
          }
        },
        [VirtualKeyboardEvent.CLOSE]: (e: IpcMainEvent) => {
          if (
            isFromThisWindow(e) &&
            keyboard.isEnabled &&
            this.isFocused()
          ) {
            keyboard.close()
          }
        },
        [VirtualKeyboardEvent.TOGGLE]: (e: IpcMainEvent, options?: ToggleKeyboardOptions) => {
          if (
            isFromThisWindow(e) &&
            keyboard.isEnabled &&
            this.isFocused()
          ) {
            keyboard.toggle(this)
            if (options?.focusPage) {
              // Tapping the toolbar's keyboard button took focus from the page, where the keys must go.
              this.getBrowserView()?.webContents.focus()
            }
          }
        },
      }

      Object.entries(ipcEvents).forEach(event => ipcMain.on(...event))
      this.on('close', () => Object.entries(ipcEvents).forEach(event => ipcMain.removeListener(...event)))
    }
  }
}
