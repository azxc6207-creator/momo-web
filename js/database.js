// IndexedDB 封裝。資料庫版本以 onupgradeneeded 逐級升級，只新增、不刪除。
import { CONFIG } from "./config.js";

let dbPromise = null;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(CONFIG.dbName, CONFIG.dbVersion);
      req.onupgradeneeded = (e) => {
        const db = req.result;
        const old = e.oldVersion;
        if (old < 1) {
          db.createObjectStore("state");
          db.createObjectStore("meta");
          db.createObjectStore("snapshots", { autoIncrement: true });
        }
        // 之後的版本：if (old < 2) { ... 只新增 ... }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function run(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const out = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(out && out.result !== undefined ? out.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export const db = {
  get: (store, key) => run(store, "readonly", (s) => s.get(key)),
  set: (store, key, value) => run(store, "readwrite", (s) => s.put(value, key)),
  del: (store, key) => run(store, "readwrite", (s) => s.delete(key)),
  add: (store, value) => run(store, "readwrite", (s) => s.add(value)),
  /** 回傳 [[key, value], ...]（依 key 由小到大） */
  entries: (store) => open().then((d) => new Promise((resolve, reject) => {
    const out = [];
    const req = d.transaction(store, "readonly").objectStore(store).openCursor();
    req.onsuccess = () => { const c = req.result; if (c) { out.push([c.key, c.value]); c.continue(); } else resolve(out); };
    req.onerror = () => reject(req.error);
  })),
};

export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch (e) { /* 忽略 */ }
  return false;
}
