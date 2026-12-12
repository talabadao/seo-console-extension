// Hand a capture from the side panel to the pop-out editor window. The data URL
// of a full-page screenshot can be tens of MB, past chrome.storage quotas, so we
// stash it in IndexedDB (same extension origin, shared across extension pages)
// keyed by a short id that travels in the editor URL. Entries are one-shot:
// the editor deletes its entry on read, and stale ones are swept on write.

const DB_NAME = 'seo-console';
const STORE = 'captures';
const TTL_MS = 10 * 60 * 1000; // sweep anything older than 10 minutes

export interface StoredCapture {
  dataUrl: string;
  width: number;
  height: number;
  kind: string;
  filename: string;
  createdAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('indexedDB open failed'));
  });
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        t.oncomplete = () => {
          db.close();
          resolve(req.result as T);
        };
        t.onerror = () => {
          db.close();
          reject(t.error ?? new Error('indexedDB transaction failed'));
        };
      }),
  );
}

/** Store a capture and return the id to pass to the editor window. */
export async function putCapture(c: Omit<StoredCapture, 'createdAt'>): Promise<string> {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const record: StoredCapture = { ...c, createdAt: Date.now() };
  await tx('readwrite', (s) => s.put(record, id));
  void sweep();
  return id;
}

/** Read and delete a capture by id (one-shot). */
export async function takeCapture(id: string): Promise<StoredCapture | null> {
  const rec = await tx<StoredCapture | undefined>('readonly', (s) => s.get(id));
  if (!rec) return null;
  await tx('readwrite', (s) => s.delete(id)).catch(() => {});
  return rec;
}

/** Drop stale entries left behind if an editor window was closed before reading. */
async function sweep(): Promise<void> {
  try {
    const db = await openDb();
    const t = db.transaction(STORE, 'readwrite');
    const store = t.objectStore(STORE);
    const cursorReq = store.openCursor();
    cursorReq.onsuccess = () => {
      const cur = cursorReq.result;
      if (!cur) return;
      const v = cur.value as StoredCapture;
      if (!v || typeof v.createdAt !== 'number' || Date.now() - v.createdAt > TTL_MS) cur.delete();
      cur.continue();
    };
    t.oncomplete = () => db.close();
  } catch {
    /* best-effort */
  }
}
