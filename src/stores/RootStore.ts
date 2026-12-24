import React, { createContext, useContext } from 'react';
import { AdminStore } from './AdminStore';
import { AuthStore } from './AuthStore';
import { FilesStore } from './FilesStore';
import { NewsStore } from './NewsStore';

export class RootStore {
  authStore: AuthStore;
  filesStore: FilesStore;
  newsStore: NewsStore;
  adminStore: AdminStore;

  constructor() {
    this.filesStore = new FilesStore();
    this.newsStore = new NewsStore();
    this.adminStore = new AdminStore();
    this.authStore = new AuthStore(() => {
      this.filesStore.reset();
      this.newsStore.reset();
      this.adminStore.reset();
    });
    this.adminStore.setCallbacks({
      getCurrentUserId: () => this.authStore.currentUserId,
      getCurrentGroupId: () => this.authStore.currentGroupId,
      onCurrentPermissionsChanged: () => this.authStore.loadPermissions(),
    });
  }
}

export const rootStore = new RootStore();

const StoreContext = createContext<RootStore>(rootStore);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return React.createElement(StoreContext.Provider, { value: rootStore }, children);
};

export const useStores = (): RootStore => useContext(StoreContext);
