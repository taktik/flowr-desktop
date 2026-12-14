import { observable, action, makeObservable } from 'mobx'
import * as React from 'react'
import { TweenLite } from 'gsap'

import { Tab } from '~/renderer/app/models'

import {
  TAB_ANIMATION_DURATION,
  defaultTabOptions,
  TABS_PADDING,
  TOOLBAR_HEIGHT,
  TAB_ANIMATION_EASING,
} from '~/renderer/app/constants'

import HorizontalScrollbar from '~/renderer/app/components/HorizontalScrollbar'
import store from '.'
import { ipcRenderer } from 'electron'
import { backToFlowr, getColorBrightness } from '../utils'
import { Vibrant } from 'node-vibrant/browser'

interface AddTabMessage {
  id: number
  title: string
  icon?: Uint8Array<ArrayBuffer>
  active?: boolean
}

export class TabsStore {
  @observable
  public isDragging = false

  @observable
  public scrollbarVisible = false

  // makeObservable skips a field the instance doesn't have yet, so it needs a starting value.
  @observable
  public hoveredTabId: number = undefined

  @observable
  public list: Tab[] = []

  @observable
  public scrollable = false

  public removedTabs = 0

  public lastScrollLeft = 0
  public lastMouseX = 0
  public mouseStartX = 0
  public tabStartX = 0

  public closedUrl = ''

  public scrollbarRef = React.createRef<HorizontalScrollbar>()
  public containerRef = React.createRef<HTMLDivElement>()

  private rearrangeTabsTimer = {
    canReset: false,
    time: 0,
    interval: null as NodeJS.Timeout | null,
  }

  constructor(public readonly maxTab: number) {
    makeObservable(this)
    window.addEventListener('mouseup', this.onMouseUp)
    window.addEventListener('mousemove', this.onMouseMove)
    window.addEventListener('resize', this.onResize)

    this.rearrangeTabsTimer.interval = setInterval(() => {
      // Set widths and positions for tabs 3 seconds after a tab was closed
      if (
        this.rearrangeTabsTimer.canReset &&
        this.rearrangeTabsTimer.time === 3
      ) {
        this.removedTabs = 0
        this.updateTabsBounds(true)
        this.rearrangeTabsTimer.canReset = false
      }
      this.rearrangeTabsTimer.time++
    }, 1000)

    ipcRenderer.on('tabs-resize', () => {
      this.updateTabsBounds(false)
    })

    ipcRenderer.on(
      'api-tabs-create',
      (e: Electron.IpcRendererEvent, options: chrome.tabs.CreateProperties, isNext: boolean) => {
        if (isNext) {
          const index =
            store.tabGroups.currentGroup.tabs.indexOf(this.selectedTab) + 1
          options.index = index
        }

        this.addTab(options)
      },
    )

    ipcRenderer.on('add-tab', (e: Electron.IpcRendererEvent, options: AddTabMessage) => void this.onAddTab(options))

    ipcRenderer.on('remove-tab', (e: Electron.IpcRendererEvent, id: number) => {
      const tab = this.getTabById(id)
      if (tab) {
        tab.close()
      }
    })

    ipcRenderer.on('update-tab-title', (e: Electron.IpcRendererEvent, data: { id: number; title: string }) => {
      const tab = this.getTabById(data.id)
      if (tab) {
        tab.title = data.title
      }
    })

    ipcRenderer.on('select-tab', (e: Electron.IpcRendererEvent, id: number) => {
      const tab = this.getTabById(id)
      if (tab) {
        tab.select()
      }
    })

    ipcRenderer.on(
      'found-in-page',
      (
        e: Electron.IpcRendererEvent,
        { activeMatchOrdinal, matches, requestId }: Electron.FoundInPageResult,
      ) => {
        const tab = this.list.find(x => x.findRequestId === requestId)

        if (tab) {
          tab.findOccurrences = `${activeMatchOrdinal}/${matches}`
        }
      },
    )
  }

  private async onAddTab(options: AddTabMessage): Promise<void> {
    let tab = this.list.find(x => x.id === options.id)

    if (tab) {
      tab.isClosing = false
      this.updateTabsBounds(true)
      clearTimeout(tab.removeTimeout)

      if (options.active) {
        tab.select()
      }
    } else {
      tab = this.addTab({}, true)
      tab.id = options.id
      tab.title = options.title
      if (options.icon) {
        try {
          tab.favicon = URL.createObjectURL(new Blob([options.icon]))

          const palette = await Vibrant.from(tab.favicon).getPalette()
          if (getColorBrightness(palette.Vibrant.hex) < 170) {
            tab.background = palette.Vibrant.hex
          }
        } catch (error) {
          console.error('Failed to set the icon', error)
        }
      }

      tab.select()
    }
  }

  public resetRearrangeTabsTimer(): void {
    this.rearrangeTabsTimer.time = 0
    this.rearrangeTabsTimer.canReset = true
  }

  @action
  public onResize = (e: Event): void => {
    if (e.isTrusted) {
      this.removedTabs = 0
      this.updateTabsBounds(false)
    }
  }

  public get containerWidth(): number {
    if (this.containerRef.current) {
      return this.containerRef.current.offsetWidth
    }
    return 0
  }

  public get selectedTab(): Tab | undefined {
    return this.getTabById(store.tabGroups.currentGroup.selectedTabId)
  }

  public get hoveredTab(): Tab | undefined {
    return this.getTabById(this.hoveredTabId)
  }

  public getTabById(id: number): Tab | undefined {
    return this.list.find(x => x.id === id)
  }

  @observable
  public isMaxTab = false

  @action
  public addTab(options = defaultTabOptions, isWindow = false): Tab {
    this.isMaxTab = this.list.length >= this.maxTab
    if (this.isMaxTab) {
      throw Error('max number of tab reach')
    }
    if (isWindow) {
      store.overlay.visible = false
    }

    if (options.active) {
      store.overlay.visible = false
    }

    this.removedTabs = 0

    const tab = new Tab(options, store.tabGroups.currentGroupId, isWindow)

    if (options.index !== undefined) {
      this.list.splice(options.index, 0, tab)
    } else {
      this.list.push(tab)
    }
    this.isMaxTab = this.list.length >= this.maxTab

    if (!isWindow) {
      this.emitEvent('onCreated', tab.getApiTab())
    }

    requestAnimationFrame(() => {
      tab.setLeft(tab.getLeft(), false)
      this.updateTabsBounds(true)

      this.scrollbarRef.current?.scrollToEnd(TAB_ANIMATION_DURATION * 1000)
    })

    return tab
  }

  public removeTab(id: number): void {
    const index = this.list.findIndex(tab => tab.id === id)
    if (index !== -1) {
      this.list.splice(index, 1)
    }
    this.isMaxTab = this.list.length >= this.maxTab
    if (this.list.length < 1) {
      backToFlowr()
    }
  }

  @action
  public updateTabsBounds(animation: boolean): void {
    this.setTabsWidths(animation)
    this.setTabsLefts(animation)
  }

  @action
  public setTabsWidths(animation: boolean): void {
    const tabs = this.list.filter(
      x => !x.isClosing && x.tabGroupId === store.tabGroups.currentGroupId,
    )

    const containerWidth = this.containerWidth

    for (const tab of tabs) {
      const width = tab.getWidth(containerWidth, tabs)
      tab.setWidth(width, animation)

      this.scrollable = width === 72
    }
  }

  @action
  public setTabsLefts(animation: boolean): void {
    const tabs = this.list.filter(
      x => !x.isClosing && x.tabGroupId === store.tabGroups.currentGroupId,
    )

    const { containerWidth } = store.tabs

    let left = 0

    for (const tab of tabs) {
      tab.setLeft(left, animation)

      left += tab.width + TABS_PADDING
    }

    store.addTab.setLeft(
      Math.min(left, containerWidth + TABS_PADDING),
      animation,
    )
  }

  @action
  public replaceTab(firstTab: Tab, secondTab: Tab): void {
    secondTab.setLeft(firstTab.getLeft(true), true)

    const index = this.list.indexOf(secondTab)

    this.list[this.list.indexOf(firstTab)] = secondTab
    this.list[index] = firstTab
  }

  public getTabsToReplace(callingTab: Tab, direction: string): void {
    const tabs = this.list

    const index = tabs.indexOf(callingTab)

    if (direction === 'left') {
      for (let i = index - 1; i >= 0; i--) {
        const tab = tabs[i]
        if (callingTab.left <= tab.width / 2 + tab.left) {
          this.replaceTab(tabs[i + 1], tab)
        } else {
          break
        }
      }
    } else if (direction === 'right') {
      for (let i = index + 1; i < tabs.length; i++) {
        const tab = tabs[i]
        if (callingTab.left + callingTab.width >= tab.width / 2 + tab.left) {
          this.replaceTab(tabs[i - 1], tab)
        } else {
          break
        }
      }
    }
  }

  @action
  public onMouseUp = (): void => {
    const selectedTab = this.selectedTab

    this.isDragging = false

    this.setTabsLefts(true)

    if (selectedTab) {
      selectedTab.isDragging = false
    }
  }

  @action
  public onMouseMove = (e: MouseEvent): void => {
    const tabGroup = store.tabGroups.currentGroup
    if (!tabGroup) return

    const { selectedTab } = store.tabs

    if (this.isDragging) {
      const container = this.containerRef
      const { tabStartX, mouseStartX, lastMouseX, lastScrollLeft } = store.tabs

      const boundingRect = container.current.getBoundingClientRect()

      if (Math.abs(e.pageX - mouseStartX) < 5) {
        return
      }

      store.canToggleMenu = false
      selectedTab.isDragging = true

      const newLeft =
        tabStartX +
        e.pageX -
        mouseStartX -
        (lastScrollLeft - container.current.scrollLeft)

      let left = Math.max(0, newLeft)

      if (
        newLeft + selectedTab.width >
        store.addTab.left + container.current.scrollLeft - TABS_PADDING
      ) {
        left =
          store.addTab.left - selectedTab.width + lastScrollLeft - TABS_PADDING
      }

      selectedTab.setLeft(left, false)

      if (
        e.pageY > TOOLBAR_HEIGHT + 16 ||
        e.pageY < -16 ||
        e.pageX < boundingRect.left ||
        e.pageX - boundingRect.left > store.addTab.left
      ) {
        // TODO: Create a new window
      }

      this.getTabsToReplace(
        selectedTab,
        lastMouseX - e.pageX >= 1 ? 'left' : 'right',
      )

      this.lastMouseX = e.pageX
    }
  }

  public animateProperty(
    property: string,
    obj: HTMLDivElement,
    value: number,
    animation: boolean,
  ): void {
    if (obj) {
      const props: gsap.TweenVars = {
        ease: animation ? TAB_ANIMATION_EASING : undefined,
        [property]: value,
      }
      TweenLite.to(obj, animation ? TAB_ANIMATION_DURATION : 0, props)
    }
  }

  public emitEvent(name: string, ...data: unknown[]): void {
    ipcRenderer.send('emit-tabs-event', name, ...data)
  }

  public onNewTab(): void {
    const { selectedTab } = store.tabs
    if (selectedTab) {
      selectedTab.unselect()
    }

    if (! store.overlay.isNewTab || ! store.overlay.visible) {
      store.overlay.isNewTab = true
      store.overlay.visible = true
      ipcRenderer.send('hide-window')
    }
  }
}
