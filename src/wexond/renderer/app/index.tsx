import * as React from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'

import App from './components/App'
import { fonts } from '../constants'
import store from './store'
import { ipcRenderer } from 'electron'
import { listenForTextFieldTaps } from '../../../keyboard/textEntry'

ipcRenderer.setMaxListeners(0)
listenForTextFieldTaps()
// When a tap takes focus from the page, the window refocuses the field last used here: the tap, not that field, decides.
let isRefocused = false
window.addEventListener('focus', () => { isRefocused = true })
// A field focused by code since then and typed into is the one in use.
window.addEventListener('keydown', () => { isRefocused = false }, true)
window.addEventListener('pointerdown', () => {
  if (isRefocused && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur()
  }
  isRefocused = false
}, true)

const styleElement = document.createElement('style')

styleElement.textContent = `
@font-face {
  font-family: 'Roboto';
  font-style: normal;
  font-weight: 400;
  src: url(${fonts.robotoRegular}) format('woff2');
}
@font-face {
  font-family: 'Roboto';
  font-style: normal;
  font-weight: 500;
  src: url(${fonts.robotoMedium}) format('woff2');
}
@font-face {
  font-family: 'Roboto';
  font-style: normal;
  font-weight: 300;
  src: url(${fonts.robotoLight}) format('woff2');
}
`

document.head.appendChild(styleElement)
const param = new URLSearchParams(location.search)
const disableTabs = param.has('disableTabs')
const enableVirtualKeyboard = param.has('enableVirtualKeyboard')
store.tabGroups.addGroup()
const root = createRoot(document.getElementById('app'))
// Synchronous first render, as ReactDOM.render was: IPC handlers that arrive next use the overlay's input ref.
flushSync(() => root.render(<App disableTabs={disableTabs} enableVirtualKeyboard={enableVirtualKeyboard}/>))
