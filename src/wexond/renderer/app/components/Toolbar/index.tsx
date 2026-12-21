import { observer } from 'mobx-react'
import * as React from 'react'

import store from '~/renderer/app/store'
import { StyledToolbar, Buttons } from './style'
import { NavigationButtons } from '../NavigationButtons'
import { Tabbar } from '../Tabbar'
import ToolbarButton from '../ToolbarButton'
import { icons, TOOLBAR_ICON_HEIGHT } from '../../constants'
import { ipcRenderer } from 'electron'
import { Find } from '../Find'
import { backToFlowr } from '~/renderer/app/utils'
import { ToggleKeyboardOptions, VirtualKeyboardEvent } from '../../../../../keyboard/events'
import { focusedElement, isTextEntry, KEYBOARD_BUTTON_CLASS } from '../../../../../keyboard/textEntry'
import { Toolbar } from '../../models/toolbar'

// Whether the tap being handled took focus from the page; the toolbar's own focused field is then a stale one.
let isFocusFromPage = false
window.addEventListener('focus', () => { isFocusFromPage = true })
window.addEventListener('click', () => setTimeout(() => { isFocusFromPage = false }))

// Keeps a focused toolbar field focused when the keyboard button is tapped.
const keepFieldFocus = (e?: React.SyntheticEvent<HTMLDivElement>) => e?.preventDefault()

const onUpdateClick = () => {
  ipcRenderer.send('update-install')
}

@observer
class BrowserActions extends React.Component {
  public render() {
    return (<></>)
  }
}

export default observer((data: Toolbar) => {
  const onHomePress = () => {
    backToFlowr()
  }

  const onKeyboardPress = () => {
    const options: ToggleKeyboardOptions = { focusPage: isFocusFromPage || !isTextEntry(focusedElement()) }
    ipcRenderer.send(VirtualKeyboardEvent.TOGGLE, options)
  }

  return (
      <StyledToolbar isHTMLFullscreen={store.isHTMLFullscreen}>
        <NavigationButtons />
        {!data.disableTabs && (
          <>
            <Tabbar />
            <Find />
          </>
        )}
        <Buttons>
          <BrowserActions />
          {store.updateInfo.available && (
            <ToolbarButton icon={icons.download} onClick={onUpdateClick} />
          )}
          <ToolbarButton
            disabled={false}
            size={TOOLBAR_ICON_HEIGHT}
            icon={icons.home}
            onClick={onHomePress}
          />
          {data.enableVirtualKeyboard && <ToolbarButton
            disabled={false}
            size={TOOLBAR_ICON_HEIGHT}
            icon={icons.keyboard}
            className={KEYBOARD_BUTTON_CLASS}
            onMouseDown={keepFieldFocus}
            onClick={onKeyboardPress}
          />}
        </Buttons>
      </StyledToolbar>
  )
})
