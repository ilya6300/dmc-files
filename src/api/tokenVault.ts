const DB_NAME = 'dmc_exchange_vault';
const DB_VERSION = 1;
const STORE_NAME = 'refresh_store';
const TOKEN_KEY = 'refresh_token';
const ACCESS_TOKEN_KEY = 'last_access_token';

export interface StoredVaultSession {
  refreshToken: string | null;
  accessToken: string | null;
}

/**
 * Isolated storage for refresh_token and the last issued access_token
 * (needed as HTTPBearer header when refreshing after a full page reload).
 * Uses IndexedDB with an in-memory fallback if IndexedDB is unavailable.
 */
class RefreshTokenVault {
  private fallbackToken: string | null = null;
  private fallbackAccessToken: string | null = null;

  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Failed to open vault'));
    });
  }

  async save(token: string, accessToken?: string | null): Promise<void> {
    this.fallbackToken = token;
    if (accessToken !== undefined) {
      this.fallbackAccessToken = accessToken;
    }
    let db: IDBDatabase | null = null;
    try {
      db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db!.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(token, TOKEN_KEY);
        if (accessToken) {
          store.put(accessToken, ACCESS_TOKEN_KEY);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Vault write error'));
      });
    } catch {
      // Fallback already holds tokens in isolated module scope
    } finally {
      db?.close();
    }
  }

  async getSession(): Promise<StoredVaultSession> {
    let db: IDBDatabase | null = null;
    try {
      db = await this.openDb();
      const result = await new Promise<StoredVaultSession>((resolve, reject) => {
        const tx = db!.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const refreshReq = store.get(TOKEN_KEY);
        const accessReq = store.get(ACCESS_TOKEN_KEY);
        let refreshVal: string | null = null;
        let accessVal: string | null = null;

        refreshReq.onsuccess = () => {
          refreshVal = typeof refreshReq.result === 'string' ? refreshReq.result : null;
        };
        accessReq.onsuccess = () => {
          accessVal = typeof accessReq.result === 'string' ? accessReq.result : null;
        };
        tx.oncomplete = () => resolve({ refreshToken: refreshVal, accessToken: accessVal });
        tx.onerror = () => reject(tx.error ?? new Error('Vault read error'));
      });
      this.fallbackToken = result.refreshToken;
      this.fallbackAccessToken = result.accessToken;
      return result;
    } catch {
      return {
        refreshToken: this.fallbackToken,
        accessToken: this.fallbackAccessToken,
      };
    } finally {
      db?.close();
    }
  }

  async get(): Promise<string | null> {
    const session = await this.getSession();
    return session.refreshToken;
  }

  async clear(): Promise<void> {
    this.fallbackToken = null;
    this.fallbackAccessToken = null;
    let db: IDBDatabase | null = null;
    try {
      db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db!.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.delete(TOKEN_KEY);
        store.delete(ACCESS_TOKEN_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Vault clear error'));
      });
    } catch {
      // Ignore if IndexedDB unavailable
    } finally {
      db?.close();
    }
  }
}

export const refreshTokenVault = new RefreshTokenVault();
