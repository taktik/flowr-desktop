import { observable, computed, action, makeObservable } from 'mobx';

import store from '~/renderer/app/store';
import type { Tab } from './tab';
import { colors } from '~/renderer/constants';

let id = 0;

export class TabGroup {
  @observable
  public id: number = id++;

  @observable
  public name = 'New group';

  // makeObservable skips a field the instance doesn't have yet, so it needs a starting value.
  @observable
  public selectedTabId: number = undefined

  @observable
  public color: string = colors.lightBlue['500'];

  @observable
  public editMode = false;

  @observable
  public maxSize = 4;

  constructor() {
    makeObservable(this);
    const { palette } = store.tabGroups;
    this.color = palette[Math.floor(Math.random() * palette.length)];
  }

  @computed
  public get isSelected(): boolean {
    return store.tabGroups.currentGroupId === this.id;
  }

  public get tabs(): Tab[] {
    return store.tabs.list.filter(x => x.tabGroupId === this.id);
  }

  @action
  public select(): void {
    store.tabGroups.currentGroupId = this.id;

    setTimeout(() => {
      store.tabs.updateTabsBounds(false);
    }, 1);
  }
}
