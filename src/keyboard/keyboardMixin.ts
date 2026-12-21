import { BrowserWindow, ipcMain, IpcMainEvent } from 'electron'
import { keyboard } from './keyboardController'
import { VirtualKeyboardEvent } from './events'

// tslint:disable-next-line: function-name
export function KeyboardMixin<T extends new (...args: any[]) => BrowserWindow>(baseWindow: T): T {
  return class extends baseWindow {
    constructor(...args: any[]) {
      super(...args)

      const canHandle = (e: IpcMainEvent): boolean =>
        (e.sender === this.webContents || e.sender === this.getBrowserView()?.webContents) &&
        keyboard.isEnabled &&
        this.isFocused()

      const ipcEvents = {
        [VirtualKeyboardEvent.OPEN]: (e: IpcMainEvent) => {
          if (canHandle(e)) {
            keyboard.open(this)
          }
        },
        [VirtualKeyboardEvent.CLOSE]: (e: IpcMainEvent) => {
          if (canHandle(e)) {
            keyboard.close()
          }
        },
        [VirtualKeyboardEvent.TOGGLE]: (e: IpcMainEvent, shouldFocusPage?: boolean) => {
          if (canHandle(e)) {
            keyboard.toggle(this)
            if (shouldFocusPage) {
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
