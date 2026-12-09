import { ipcRenderer } from 'electron'
import * as react from 'react'
import * as reactDom from 'react-dom'
import * as reactDomClient from 'react-dom/client'
import * as typescriptStateMachine from 'typescript-state-machine'
import * as reactFontawesome from '@fortawesome/react-fontawesome'
import * as fontawesomeSvgCore from '@fortawesome/fontawesome-svg-core'
import * as freeSolidSvgIcons from '@fortawesome/free-solid-svg-icons'
import * as styledComponents from 'styled-components'
import * as moment from 'moment'
import { VirtualKeyboardEvent } from '../../keyboard/events'

declare global {
  interface Window {
    global: Window
  }
}

const production = process.env.NODE_ENV !== 'dev' && process.env.NODE_ENV !== 'development'
const nodeRequire: Record<string, unknown> = {
  'react': react,
  'react-dom': reactDom,
  'react-dom/client': reactDomClient,
  'typescript-state-machine': typescriptStateMachine,
  '@fortawesome/react-fontawesome': reactFontawesome,
  '@fortawesome/fontawesome-svg-core': fontawesomeSvgCore,
  '@fortawesome/free-solid-svg-icons': freeSolidSvgIcons,
  'styled-components': styledComponents,
  'moment': moment,
}

process.once('loaded', () => {
  window.global = window.global || window

  Object.assign(globalThis, {
    require: (moduleName: string): unknown => {
      const requiredModule = nodeRequire[moduleName]

      if (!requiredModule) {
        throw Error(`Cannot find module ${moduleName}. It must be explicitely exported from the preload script.`)
      }

      return requiredModule
    },
    ipcRenderer,
    openKeyboard: () => ipcRenderer.send(VirtualKeyboardEvent.OPEN),
    closeKeyboard: () => ipcRenderer.send(VirtualKeyboardEvent.CLOSE),
  })

  if (!production) {
    Object.assign(globalThis, { process })
  }
})

export {}
