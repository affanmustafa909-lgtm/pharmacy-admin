import {
  buildCacheKey,
  buildCacheScope,
  clearCache,
  getInFlightGet,
  invalidateCacheForMutation,
  isCacheableGetPath,
  isEntryFresh,
  isNavigatorOnline,
  markSyncEnd,
  markSyncStart,
  readCachedEntry,
  setInFlightGet,
  writeCachedEntry,
} from './offlineCache'

const TOKEN_KEY = 'hera-admin-token'

const DEFAULT_LOCAL_API =
  typeof window !== 'undefined' && window.location.hostname === '127.0.0.1'
    ? 'http://127.0.0.1:4000'
    : 'http://localhost:4000'

export const API_BASE = (import.meta.env.VITE_API_BASE_URL?.trim() || DEFAULT_LOCAL_API).replace(/\/$/, '')

async function fetchWithFallback(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${API_BASE}${path}`, init)
  } catch (err) {
    const alt =
      API_BASE === 'http://localhost:4000'
        ? 'http://127.0.0.1:4000'
        : API_BASE === 'http://127.0.0.1:4000'
          ? 'http://localhost:4000'
          : null
    if (alt) {
      try {
        return await fetch(`${alt}${path}`, init)
      } catch {
        // Fall through to clear error below
      }
    }
    const detail = err instanceof Error ? err.message : 'Network error'
    throw new Error(`Cannot reach Hera API at ${API_BASE} (${detail}). Ensure the backend is running on port 4000.`)
  }
}

export function authToken() {
  return sessionStorage.getItem(TOKEN_KEY) ?? ''
}

export function setAuthToken(token: string) {
  if (token) {
    sessionStorage.setItem(TOKEN_KEY, token)
  } else {
    sessionStorage.removeItem(TOKEN_KEY)
    void clearCache()
  }
}

export function currentCacheScope(): string {
  return buildCacheScope(authToken(), getPortalLock()?.storeId)
}

export async function apiFetch(path: string, init: RequestInit = {}) {
  const method = (init.method ?? 'GET').toUpperCase()
  const scope = currentCacheScope()
  const cacheableGet = method === 'GET' && isCacheableGetPath(path)

  if (method !== 'GET' && !isNavigatorOnline()) {
    throw new Error('You are offline. Reconnect to save changes to the server.')
  }

  if (cacheableGet && !isNavigatorOnline()) {
    const cached = await readCachedEntry(scope, path)
    if (cached) {
      markSyncEnd(false, true)
      return cached.data
    }
    throw new Error('Offline — this data has not been cached yet. Reconnect to load it.')
  }

  if (cacheableGet) {
    const key = buildCacheKey(scope, path)
    const existing = getInFlightGet(key)
    if (existing) return existing
  }

  const runRequest = async () => {
    const headers = new Headers(init.headers)
    if (!headers.has('Content-Type') && init.body && !(init.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json')
    }
    const token = authToken()
    if (token) headers.set('Authorization', `Bearer ${token}`)

    if (cacheableGet) markSyncStart()
    let response: Response
    try {
      response = await fetchWithFallback(path, { cache: 'no-store', ...init, headers })
    } catch (networkErr) {
      if (cacheableGet) {
        const fallback = await readCachedEntry(scope, path)
        if (fallback) {
          markSyncEnd(false, true)
          return fallback.data
        }
        markSyncEnd(false, false)
      }
      throw networkErr
    }

    if (response.status === 401) {
      if (cacheableGet) markSyncEnd(false, false)
      setAuthToken('')
      throw new Error('Sign in required')
    }
    if (!response.ok) {
      if (cacheableGet) markSyncEnd(false, false)
      let message = `Request failed (${response.status})`
      try {
        const payload = (await response.json()) as { message?: string }
        if (payload.message) message = payload.message
      } catch {
        message = `Request failed (${response.status})`
      }
      throw new Error(message)
    }
    if (response.status === 204) {
      if (method !== 'GET') void invalidateCacheForMutation(scope, path)
      if (cacheableGet) markSyncEnd(true, false)
      return null
    }
    const type = response.headers.get('content-type') ?? ''
    if (type.includes('application/json')) {
      const json = await response.json()
      if (cacheableGet) {
        await writeCachedEntry(scope, path, json)
        markSyncEnd(true, false)
      } else if (method !== 'GET') {
        const cleanPath = path.split('?')[0]
        const isDryRunImport = cleanPath === '/admin/products/import/upload' || cleanPath === '/admin/products/import/preview'
        const isEmptyCommit =
          cleanPath === '/admin/products/import/commit' &&
          typeof json === 'object' &&
          json !== null &&
          Number((json as { saved?: unknown }).saved ?? 0) === 0 &&
          Number((json as { imported?: unknown }).imported ?? 0) === 0
        if (!isDryRunImport && !isEmptyCommit) {
          await invalidateCacheForMutation(scope, path)
        }
      }
      return json
    }
    if (method !== 'GET') await invalidateCacheForMutation(scope, path)
    if (cacheableGet) markSyncEnd(true, false)
    return response.blob()
  }

  if (cacheableGet) {
    const key = buildCacheKey(scope, path)
    return setInFlightGet(key, runRequest())
  }
  return runRequest()
}

/**
 * Background prefetch for upcoming paginated pages or core modules.
 * Only runs when online and skips if a fresh cache entry already exists.
 */
export async function prefetchGet(path: string): Promise<void> {
  if (!isNavigatorOnline() || !authToken() || !isCacheableGetPath(path)) return
  const scope = currentCacheScope()
  const existing = await readCachedEntry(scope, path)
  if (existing && isEntryFresh(existing)) return
  try {
    await apiFetch(path)
  } catch {
    /* silent background prefetch */
  }
}

/** Fetch a private media path with Bearer auth and return an object URL (caller should revoke). */
export async function fetchPrivateObjectUrl(path: string) {
  const blob = (await apiFetch(path)) as Blob
  return { url: URL.createObjectURL(blob), type: blob.type || '' }
}

export type PortalLock = { mode: 'store'; storeId: string }

const PORTAL_LOCK_KEY = 'hera_portal_lock'

export function getPortalLock(): PortalLock | null {
  try {
    const raw = localStorage.getItem(PORTAL_LOCK_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PortalLock>
    if (parsed.mode === 'store' && typeof parsed.storeId === 'string' && parsed.storeId) {
      return { mode: 'store', storeId: parsed.storeId }
    }
    return null
  } catch {
    return null
  }
}

export function setPortalLock(lock: PortalLock | null) {
  try {
    if (lock) {
      localStorage.setItem(PORTAL_LOCK_KEY, JSON.stringify(lock))
    } else {
      localStorage.removeItem(PORTAL_LOCK_KEY)
    }
  } catch {
    /* ignore storage errors */
  }
}

export async function fetchPublicStores(): Promise<Array<{ id: string; code: string; name: string; status: string }>> {
  const response = await fetchWithFallback('/auth/stores', {})
  if (!response.ok) return []
  const payload = (await response.json()) as {
    stores?: Array<{ id: string; code: string; name: string; status: string }>
  }
  return payload.stores ?? []
}

export async function login(
  email: string,
  password: string,
  options?: { portalMode?: 'admin' | 'store'; storeId?: string },
) {
  const response = await fetchWithFallback('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      ...(options?.portalMode ? { portalMode: options.portalMode } : {}),
      ...(options?.storeId ? { storeId: options.storeId } : {}),
    }),
  })
  const payload = (await response.json()) as { message?: string; token?: string }
  if (!response.ok || !payload.token) throw new Error(payload.message || 'Sign in failed')
  if (options?.portalMode === 'store' && options.storeId) {
    setPortalLock({ mode: 'store', storeId: options.storeId })
  } else {
    setPortalLock(null)
  }
  setAuthToken(payload.token)
}
