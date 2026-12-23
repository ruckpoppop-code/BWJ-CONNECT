const DB_NAME = 'bwj_remap_bin_vault_v1';
const STORE_NAME = 'bin_blobs';

function openBinDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveBinBlob(fileId: string, bytes: Uint8Array): Promise<void> {
  try {
    const db = await openBinDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(new Uint8Array(bytes), fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    });
    db.close();
  } catch {
    // Graceful fallback: in-memory state still works for current session
  }
}

export async function loadAllBinBlobs(): Promise<Record<string, Uint8Array>> {
  try {
    const db = await openBinDb();
    const result = await new Promise<Record<string, Uint8Array>>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const keysReq = store.getAllKeys();
      const valsReq = store.getAll();
      tx.oncomplete = () => {
        const out: Record<string, Uint8Array> = {};
        const keys = keysReq.result ?? [];
        const vals = valsReq.result ?? [];
        for (let i = 0; i < keys.length; i++) {
          const k = String(keys[i]);
          const v = vals[i];
          if (v instanceof Uint8Array) {
            out[k] = v;
          } else if (v instanceof ArrayBuffer) {
            out[k] = new Uint8Array(v);
          }
        }
        resolve(out);
      };
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB read failed'));
    });
    db.close();
    return result;
  } catch {
    return {};
  }
}

export async function loadBinBlob(fileId: string): Promise<Uint8Array | null> {
  try {
    const db = await openBinDb();
    const result = await new Promise<Uint8Array | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(fileId);
      tx.oncomplete = () => {
        const val = req.result;
        if (val instanceof Uint8Array) {
          resolve(val);
        } else if (val instanceof ArrayBuffer) {
          resolve(new Uint8Array(val));
        } else {
          resolve(null);
        }
      };
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB single read failed'));
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteBinBlob(fileId: string): Promise<void> {
  try {
    const db = await openBinDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete failed'));
    });
    db.close();
  } catch {
    // Ignore storage errors gracefully
  }
}
