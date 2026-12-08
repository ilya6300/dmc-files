const DB_NAME = 'dmc_exchange_vault';
const DB_VERSION = 1;
const STORE_NAME = 'refresh_store';
const TOKEN_KEY = 'refresh_token';

/**
 * Isolated storage for refresh_token, strictly separate from in-memory access_token.
 * Uses IndexedDB with an in-memory fallback if IndexedDB is unavailable.
 */
class RefreshTokenVault {
  private fallbackToken: string | null = null;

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

  async save(token: string): Promise<void> {
    this.fallbackToken = token;
    let db: IDBDatabase | null = null;
    try {
      db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db!.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(token, TOKEN_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Vault write error'));
      });
    } catch {
      // Fallback already holds token in isolated module scope
    } finally {
      db?.close();
    }
  }

  async get(): Promise<string | null> {
    let db: IDBDatabase | null = null;
    try {
      db = await this.openDb();
      const result = await new Promise<string | null>((resolve, reject) => {
        const tx = db!.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(TOKEN_KEY);
        req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
        req.onerror = () => reject(req.error ?? new Error('Vault read error'));
      });
      // Sync in-memory fallback with authoritative IndexedDB state (including cross-tab clears)
      this.fallbackToken = result;
      return result;
    } catch {
      return this.fallbackToken;
    } finally {
      db?.close();
    }
  }

  async clear(): Promise<void> {
    this.fallbackToken = null;
    let db: IDBDatabase | null = null;
    try {
      db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db!.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.delete(TOKEN_KEY);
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
