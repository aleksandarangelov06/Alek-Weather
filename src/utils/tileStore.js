// Finished radar tiles, kept for the next time the app starts. Used by the tile worker
// (hrrrWorker.js): reading and saving a timeline of them held up the page as the radar opened.
// The page itself only does it where there is no worker.

const STORE_DB = 'alek-weather-hrrr'
const STORE = 'tiles'
const STORE_KEEP_SEC = 4 * 3600
let dbPromise = null

function openStore() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    let req
    try { req = indexedDB.open(STORE_DB, 1) } catch { resolve(null); return }
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE).createIndex('run', 'run')
    }
    req.onsuccess = () => {
      const db = req.result
      try {
        const cutoff = Date.now() / 1000 - STORE_KEEP_SEC
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).index('run').openCursor(IDBKeyRange.upperBound(cutoff)).onsuccess = (e) => {
          const cursor = e.target.result
          if (cursor) { cursor.delete(); cursor.continue() }
        }
      } catch { /* left for next time */ }
      resolve(db)
    }
    req.onerror = () => resolve(null)
    req.onblocked = () => resolve(null)
  })
  return dbPromise
}

export async function storedTile(key) {
  const db = await openStore()
  if (!db) return undefined
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE).objectStore(STORE).get(key)
      req.onsuccess = () => resolve(req.result ? req.result.rec : undefined)
      req.onerror = () => resolve(undefined)
    } catch { resolve(undefined) }
  })
}

// Fire and forget: a tile that fails to store is only drawn again next time.
export async function storeTile(key, run, rec) {
  const db = await openStore()
  if (!db) return
  try { db.transaction(STORE, 'readwrite').objectStore(STORE).put({ run, rec }, key) } catch { /* not kept */ }
}
