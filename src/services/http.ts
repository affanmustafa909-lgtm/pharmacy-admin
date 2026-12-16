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
  if (token) sessionStorage.setItem(TOKEN_KEY, token)
  else sessionStorage.removeItem(TOKEN_KEY)
}

export async function apiFetch(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  if (!headers.has('Content-Type') && init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }
  const token = authToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fetchWithFallback(path, { cache: 'no-store', ...init, headers })
  if (response.status === 401) {
    setAuthToken('')
    throw new Error('Sign in required')
  }
  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const payload = (await response.json()) as { message?: string }
      if (payload.message) message = payload.message
    } catch {
      message = `Request failed (${response.status})`
    }
    throw new Error(message)
  }
  if (response.status === 204) return null
  const type = response.headers.get('content-type') ?? ''
  if (type.includes('application/json')) return response.json()
  return response.blob()
}

/** Fetch a private media path with Bearer auth and return an object URL (caller should revoke). */
export async function fetchPrivateObjectUrl(path: string) {
  const blob = (await apiFetch(path)) as Blob
  return { url: URL.createObjectURL(blob), type: blob.type || '' }
}

export async function login(email: string, password: string) {
  const response = await fetchWithFallback('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const payload = (await response.json()) as { message?: string; token?: string }
  if (!response.ok || !payload.token) throw new Error(payload.message || 'Sign in failed')
  setAuthToken(payload.token)
}
