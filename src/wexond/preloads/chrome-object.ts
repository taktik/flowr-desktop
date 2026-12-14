type ChromeObject = {
  app?: Record<string, unknown>
  csi?: () => Record<string, number>
  loadTimes?: () => Record<string, number | string | boolean>
}

/**
 * Gives the page the `window.chrome` members that Google Chrome exposes on every page.
 * YouTube stops sending video after about 60 s to a browser that lacks `app`, `csi` and `loadTimes` together.
 * Runs in the page's own world, so it must not reference anything outside its body.
 */
export function defineChromeObject(): void {
  // `window.chrome` is typed by @types/chrome as the extension API, which a web page never has.
  const existing: unknown = Reflect.get(window, 'chrome')
  // Kept mutable: YouTube's cast script adds `chrome.cast` to this object.
  const chrome: ChromeObject = typeof existing === 'object' && existing !== null ? existing : {}
  Reflect.set(window, 'chrome', chrome)
  const timeOrigin = performance.timeOrigin

  if (!chrome.app) {
    chrome.app = {
      isInstalled: false,
      InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
      RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
      getDetails: (): null => null,
      getIsInstalled: () => false,
      installState: (callback?: (state: string) => void): void => callback?.('not_installed'),
      runningState: () => 'cannot_run',
    }
  }
  if (!chrome.csi) {
    chrome.csi = () => ({
      startE: timeOrigin,
      onloadT: timeOrigin + 500,
      pageT: performance.now(),
      tran: 15,
    })
  }
  if (!chrome.loadTimes) {
    chrome.loadTimes = () => {
      const start = timeOrigin / 1000
      return {
        requestTime: start,
        startLoadTime: start,
        commitLoadTime: start + 0.1,
        finishDocumentLoadTime: start + 0.4,
        finishLoadTime: start + 0.5,
        firstPaintTime: start + 0.3,
        firstPaintAfterLoadTime: 0,
        navigationType: 'Other',
        wasFetchedViaSpdy: true,
        wasNpnNegotiated: true,
        npnNegotiatedProtocol: 'h2',
        wasAlternateProtocolAvailable: false,
        connectionInfo: 'h2',
      }
    }
  }
}
