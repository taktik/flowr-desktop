import { ipcRenderer } from 'electron'
import { VirtualKeyboardEvent } from './events'

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number'])

/** Class of a button that toggles the keyboard itself: a tap on it is left to the button. */
export const KEYBOARD_BUTTON_CLASS = 'virtual-keyboard-button'

/** Whether the element takes typed text, so the virtual keyboard should be open while it has focus. */
export function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) {
    return !target.readOnly && !target.disabled
  }
  if (target instanceof HTMLInputElement) {
    return TEXT_INPUT_TYPES.has(target.type) && !target.readOnly && !target.disabled
  }
  return target instanceof HTMLElement && target.isContentEditable
}

/** The focused element, looked up inside web components, whose host is what `document.activeElement` gives. */
export function focusedElement(): Element | null {
  let element = document.activeElement
  while (element?.shadowRoot?.activeElement) {
    element = element.shadowRoot.activeElement
  }
  return element
}

/**
 * Open the keyboard when a tap leaves a text field focused, close it when a tap leaves anything else focused.
 * On a tap, not on focus: the keyboard button hands focus back to the field, which must not reopen the keyboard.
 */
export function openKeyboardOnTextFieldTaps(): void {
  window.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest(`.${KEYBOARD_BUTTON_CLASS}`)) return
    // Once the page's click handlers and labels have moved focus where the tap leads.
    setTimeout(() => {
      const element = focusedElement()
      // This script does not run inside frames, so it cannot tell what a frame's focused element is.
      if (element instanceof HTMLIFrameElement) return
      ipcRenderer.send(isTextEntry(element) ? VirtualKeyboardEvent.OPEN : VirtualKeyboardEvent.CLOSE)
    })
  }, true)
}
