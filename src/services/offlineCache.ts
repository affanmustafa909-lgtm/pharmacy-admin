/**
 * Hera Pharmacy Admin Portal — Reusable Data Caching & Offline Storage Engine
 *
 * Uses IndexedDB (with L1 in-memory Map and in-flight GET deduplication) to cache
 * authenticated, store-scoped JSON responses safely without storing credentials.
 */

export interface CacheEntry<T = unknown> {
  key: string
  scope: string
  path: string
  module: CacheModuleCategory
  data: T
  cachedAt: number
  expiresAt: number
}

export type CacheModuleCategory =
  | 'dashboard'
  | 'products'
  | 'orders'
  | 'inventory'
  | 'customers'
  | 'purchasing'
  | 'reports'
  | 'riders'
  | 'stores'
  | 'other'

export interface CacheStatusSnapshot {
  online: boolean
  syncing: boolean
  lastSyncAt: number | null
  cachedEntries: number
  servingCachedOffline: boolean
}

const DB_NAME = 'hera-admin-offline-cache-v1'
const STORE_NAME = 'entries'
const DB_VERSION = 1
const MAX_MEMORY_ENTRIES = 120
const MAX_IDB_ENTRIES = 300

const DEFAULT_TTL_MS: Record<CacheModuleCategory, number> = {
  dashboard: 2 * 60 * 1000,
  orders: 2 * 60 * 1000,
  riders: 2 * 60 * 1000,
  products: 5 * 60 * 1000,
  inventory: 5 * 60 * 1000,
  customers: 5 * 60 * 1000,
  purchasing: 5 * 60 * 1000,
  reports: 5 * 60 * 1000,
  stores: 5 * 60 * 1000,
  other: 3 * 60 * 1000,
}

const memoryCache = new Map<string, CacheEntry>()
const inFlightGets = new Map<string, Promise<unknown>>()
const statusListeners = new Set<(status: CacheStatusSnapshot) => void>()

let dbPromise: Promise<IDBDatabase | null> | null = null
let activeSyncCount = 0
let lastSyncTimestamp: number | null = null
let servingOffline = false

export function isNavigatorOnline(): boolean {
  if (typeof navigator === 'undefined') return true
  return navigator.onLine !== false
}

export function resolveModuleCategory(path: string): CacheModuleCategory {
  const clean = path.split('?')[0]
  if (clean.startsWith('/admin/snapshot')) return 'dashboard'
  if (clean.startsWith('/admin/orders') || clean.startsWith('/admin/delivery-exceptions')) return 'orders'
  if (
    clean.startsWith('/admin/products') ||
    clean.startsWith('/admin/categories') ||
    clean.startsWith('/admin/companies') ||
    clean.startsWith('/catalog')
  ) {
    return 'products'
  }
  if (
    clean.startsWith('/admin/stock') ||
    clean.startsWith('/admin/erp/racks') ||
    clean.startsWith('/admin/erp/controlled-register') ||
    clean.startsWith('/admin/erp/intelligence/inventory-forecast')
  ) {
    return 'inventory'
  }
  if (clean.startsWith('/admin/customers') || clean.startsWith('/admin/erp/khata')) return 'customers'
  if (clean.startsWith('/admin/purchasing') || clean.startsWith('/admin/erp/intelligence/suppliers')) {
    return 'purchasing'
  }
  if (
    clean.startsWith('/admin/reports') ||
    clean.startsWith('/admin/erp/accounting') ||
    clean.startsWith('/admin/erp/tax-reports') ||
    clean.startsWith('/admin/erp/intelligence/finance')
  ) {
    return 'reports'
  }
  if (
    clean.startsWith('/admin/riders') ||
    clean.startsWith('/admin/rider-duty') ||
    clean.startsWith('/admin/cod')
  ) {
    return 'riders'
  }
  if (clean.startsWith('/admin/pharmacies') || clean.startsWith('/admin/audit-log') || clean.startsWith('/admin/team')) {
    return 'stores'
  }
  return 'other'
}

export function isCacheableGetPath(path: string): boolean {
  const clean = path.split('?')[0]
  if (clean.startsWith('/auth/')) return false
  if (clean.endsWith('/export') || clean.includes('/image') || clean.includes('/documents/')) return false
  if (clean.includes('/delivery-proofs/')) return false
  return true
}

/**
 * Derive an isolated cache namespace from the JWT claims (`sub`, `role`) and portal lock.
 * Never stores the raw token or credentials.
 */
export function buildCacheScope(token: string, portalStoreId?: string | null): string {
  if (!token) return 'anonymous'
  try {
    const parts = token.split('.')
    if (parts.length < 2) return 'anonymous'
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const json = atob(base64)
    const claims = JSON.parse(json) as { sub?: string; role?: string }
    const sub = claims.sub || 'user'
    const role = claims.role || 'STAFF'
    const storeScope = portalStoreId || 'all'
    return `${sub}:${role}:${storeScope}`
  } catch {
    return 'anonymous'
  }
}

export function buildCacheKey(scope: string, path: string): string {
  return `${scope}::${path}`
}

function getStatusSnapshot(): CacheStatusSnapshot {
  return {
    online: isNavigatorOnline(),
    syncing: activeSyncCount > 0,
    lastSyncAt: lastSyncTimestamp,
    cachedEntries: memoryCache.size,
    servingCachedOffline: servingOffline || !isNavigatorOnline(),
  }
}

function emitStatus() {
  const snap = getStatusSnapshot()
  statusListeners.forEach((listener) => {
    try {
      listener(snap)
    } catch {
      /* ignore listener error */
    }
  })
}

export function subscribeCacheStatus(listener: (status: CacheStatusSnapshot) => void): () => void {
  statusListeners.add(listener)
  listener(getStatusSnapshot())
  return () => {
    statusListeners.delete(listener)
  }
}

export function getCacheStatus(): CacheStatusSnapshot {
  return getStatusSnapshot()
}

export function markSyncStart() {
  activeSyncCount += 1
  emitStatus()
}

export function markSyncEnd(succeeded: boolean, usedOfflineCache = false) {
  activeSyncCount = Math.max(0, activeSyncCount - 1)
  if (succeeded && !usedOfflineCache) {
    lastSyncTimestamp = Date.now()
    servingOffline = false
  } else if (usedOfflineCache) {
    servingOffline = true
  }
  emitStatus()
}

export function setOnlineHint(online: boolean) {
  if (online) servingOffline = false
  emitStatus()
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' })
          store.createIndex('scope', 'scope', { unique: false })
          store.createIndex('cachedAt', 'cachedAt', { unique: false })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

function setMemoryEntry(entry: CacheEntry) {
  if (memoryCache.has(entry.key)) {
    memoryCache.delete(entry.key)
  }
  memoryCache.set(entry.key, entry)
  while (memoryCache.size > MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value
    if (!oldestKey) break
    memoryCache.delete(oldestKey)
  }
}

export async function readCachedEntry<T = unknown>(scope: string, path: string): Promise<CacheEntry<T> | null> {
  const key = buildCacheKey(scope, path)
  const mem = memoryCache.get(key) as CacheEntry<T> | undefined
  if (mem) {
    // Refresh LRU order
    setMemoryEntry(mem)
    return mem
  }
  const db = await openDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(key)
      req.onsuccess = () => {
        const entry = (req.result as CacheEntry<T> | undefined) ?? null
        if (entry) setMemoryEntry(entry)
        resolve(entry)
      }
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function writeCachedEntry<T = unknown>(
  scope: string,
  path: string,
  data: T,
  ttlOverrideMs?: number,
): Promise<CacheEntry<T>> {
  const module = resolveModuleCategory(path)
  const ttl = ttlOverrideMs ?? DEFAULT_TTL_MS[module]
  const now = Date.now()
  const entry: CacheEntry<T> = {
    key: buildCacheKey(scope, path),
    scope,
    path,
    module,
    data,
    cachedAt: now,
    expiresAt: now + ttl,
  }
  setMemoryEntry(entry)
  lastSyncTimestamp = now
  servingOffline = false
  emitStatus()

  const db = await openDb()
  if (db) {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      store.put(entry)
      const countReq = store.count()
      countReq.onsuccess = () => {
        if (countReq.result > MAX_IDB_ENTRIES) {
          const idx = store.index('cachedAt')
          let toDelete = countReq.result - MAX_IDB_ENTRIES
          idx.openCursor().onsuccess = (ev) => {
            const cursor = (ev.target as IDBRequest<IDBCursorWithValue | null>).result
            if (cursor && toDelete > 0) {
              store.delete(cursor.primaryKey)
              toDelete -= 1
              cursor.continue()
            }
          }
        }
      }
    } catch {
      /* ignore IDB write error */
    }
  }
  return entry
}

export function isEntryFresh(entry: CacheEntry, now = Date.now()): boolean {
  return entry.expiresAt > now
}

export function getInFlightGet<T>(key: string): Promise<T> | undefined {
  return inFlightGets.get(key) as Promise<T> | undefined
}

export function setInFlightGet<T>(key: string, promise: Promise<T>): Promise<T> {
  inFlightGets.set(key, promise)
  promise.finally(() => {
    if (inFlightGets.get(key) === promise) {
      inFlightGets.delete(key)
    }
  })
  return promise
}

const MUTATION_INVALIDATION_PREFIXES: Array<{ match: RegExp; invalidate: string[] }> = [
  { match: /^\/admin\/products|^\/admin\/stock|^\/admin\/categories|^\/admin\/companies/, invalidate: ['/admin/products', '/admin/stock', '/admin/categories', '/admin/companies', '/admin/snapshot', '/admin/erp/intelligence', '/admin/erp/racks', '/admin/erp/controlled-register', '/catalog'] },
  { match: /^\/admin\/orders|^\/admin\/prescriptions/, invalidate: ['/admin/orders', '/admin/snapshot', '/admin/reports', '/admin/riders', '/admin/rider-duty', '/admin/erp/controlled-register'] },
  { match: /^\/admin\/purchasing/, invalidate: ['/admin/purchasing', '/admin/snapshot', '/admin/stock', '/admin/erp/accounting', '/admin/erp/intelligence'] },
  { match: /^\/admin\/riders|^\/admin\/rider-duty|^\/admin\/cod/, invalidate: ['/admin/riders', '/admin/rider-duty', '/admin/cod', '/admin/snapshot', '/admin/orders'] },
  { match: /^\/admin\/customers|^\/admin\/erp\/khata/, invalidate: ['/admin/customers', '/admin/erp/khata', '/admin/snapshot', '/admin/erp/accounting'] },
  { match: /^\/admin\/pharmacies/, invalidate: ['/admin/pharmacies', '/admin/snapshot', '/auth/stores'] },
  { match: /^\/admin\/erp\/accounting|^\/admin\/erp\/returns|^\/admin\/erp\/shifts/, invalidate: ['/admin/erp/accounting', '/admin/erp/returns', '/admin/erp/shifts', '/admin/reports', '/admin/snapshot'] },
  { match: /^\/admin\/team|^\/admin\/stores\/.*\/invites|^\/admin\/assignments/, invalidate: ['/admin/stores', '/admin/snapshot'] },
]

export async function invalidateCacheForMutation(scope: string, mutationPath: string): Promise<void> {
  const clean = mutationPath.split('?')[0]
  const prefixes = new Set<string>(['/admin/snapshot'])
  for (const rule of MUTATION_INVALIDATION_PREFIXES) {
    if (rule.match.test(clean)) {
      rule.invalidate.forEach((p) => prefixes.add(p))
    }
  }
  const prefixList = [...prefixes]

  for (const [key, entry] of memoryCache.entries()) {
    if (entry.scope === scope && prefixList.some((p) => entry.path.startsWith(p))) {
      memoryCache.delete(key)
    }
  }

  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      const req = store.index('scope').openCursor(IDBKeyRange.only(scope))
      req.onsuccess = (ev) => {
        const cursor = (ev.target as IDBRequest<IDBCursorWithValue | null>).result
        if (!cursor) {
          resolve()
          return
        }
        const entry = cursor.value as CacheEntry
        if (prefixList.some((p) => entry.path.startsWith(p))) {
          cursor.delete()
        }
        cursor.continue()
      }
      req.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
  emitStatus()
}

export async function clearCache(scope?: string): Promise<void> {
  if (!scope) {
    memoryCache.clear()
    inFlightGets.clear()
    lastSyncTimestamp = null
    servingOffline = false
  } else {
    for (const [key, entry] of memoryCache.entries()) {
      if (entry.scope === scope) memoryCache.delete(key)
    }
  }

  const db = await openDb()
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        if (!scope) {
          const req = store.clear()
          req.onsuccess = () => resolve()
          req.onerror = () => resolve()
        } else {
          const req = store.index('scope').openCursor(IDBKeyRange.only(scope))
          req.onsuccess = (ev) => {
            const cursor = (ev.target as IDBRequest<IDBCursorWithValue | null>).result
            if (!cursor) {
              resolve()
              return
            }
            cursor.delete()
            cursor.continue()
          }
          req.onerror = () => resolve()
        }
      } catch {
        resolve()
      }
    })
  }
  emitStatus()
}

/**
 * Search cached entries for the current user/store scope (used for offline search/inspection).
 */
export async function listCachedPaths(scope: string): Promise<Array<{ path: string; module: CacheModuleCategory; cachedAt: number }>> {
  const results = new Map<string, { path: string; module: CacheModuleCategory; cachedAt: number }>()
  for (const entry of memoryCache.values()) {
    if (entry.scope === scope) {
      results.set(entry.path, { path: entry.path, module: entry.module, cachedAt: entry.cachedAt })
    }
  }
  const db = await openDb()
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const req = tx.objectStore(STORE_NAME).index('scope').openCursor(IDBKeyRange.only(scope))
        req.onsuccess = (ev) => {
          const cursor = (ev.target as IDBRequest<IDBCursorWithValue | null>).result
          if (!cursor) {
            resolve()
            return
          }
          const entry = cursor.value as CacheEntry
          if (!results.has(entry.path)) {
            results.set(entry.path, { path: entry.path, module: entry.module, cachedAt: entry.cachedAt })
          }
          cursor.continue()
        }
        req.onerror = () => resolve()
      } catch {
        resolve()
      }
    })
  }
  return [...results.values()]
}
