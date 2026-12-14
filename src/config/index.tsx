import type { IpcRendererEvent } from 'electron'
import type { ConfigProps } from './types'

import * as React from 'react'
import { createRoot } from 'react-dom/client'

import { Config } from './config'

const root = createRoot(document.getElementById('config'))

ipc.on('receiveConfig', (_: IpcRendererEvent, { config, isLaunchedUrlCorrect, lastError }: ConfigProps) => {
    root.render(<Config config={config} isLaunchedUrlCorrect={isLaunchedUrlCorrect} lastError={lastError}></Config>)
})

ipc.send('getAppConfig')
