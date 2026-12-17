import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  getCurrencyConfig,
  setAppCurrency,
  subscribeCurrency,
  type CurrencyCode,
} from '../lib/currency'
import { buildHash, pageFromHash, workspaceFromHash } from '../nav'
import { createPharmacyApi, usesRemoteApi, type PharmacyAdminApi } from '../services/api'
import {
  authToken,
  currentCacheScope,
  getPortalLock,
  login as loginRequest,
  prefetchGet,
  setAuthToken,
  setPortalLock,
} from '../services/http'
import {
  getCacheStatus,
  readCachedEntry,
  setOnlineHint,
  subscribeCacheStatus,
  type CacheStatusSnapshot,
} from '../services/offlineCache'
import type { AdminSnapshot, Medicine, NewMedicineInput, OrderStatus, PageId, PharmacyLocation, PrescriptionStatus, SettingsState, StoreStatus, VerifiedRxItem } from '../types'

type Theme = 'light' | 'dark'

interface ToastItem {
  id: string
  text: string
}

interface DashboardContextValue {
  snapshot: AdminSnapshot | null
  loading: boolean
  error: string
  theme: Theme
  page: PageId
  activeStoreId: string | null
  activeStore: PharmacyLocation | null
  isStorePortal: boolean
  cacheStatus: CacheStatusSnapshot
  signedIn: boolean
  remote: boolean
  /** Active system currency — forces money labels to re-render on change. */
  currencyCode: CurrencyCode
  toasts: ToastItem[]
  go: (page: PageId, search?: string) => void
  openStore: (id: string, page?: PageId) => void
  exitStore: () => void
  setTheme: (theme: Theme) => void
  toggleTheme: () => void
  signIn: (email: string, password: string, options?: { portalMode?: 'admin' | 'store'; storeId?: string }) => Promise<boolean>
  signOut: () => void
  reload: () => Promise<AdminSnapshot | void>
  notify: (text: string) => void
  run: (task: (api: PharmacyAdminApi) => Promise<void>, success: string) => Promise<boolean>
  updateOrderStatus: (id: string, status: OrderStatus) => Promise<boolean>
  assignOrderRider: (orderNumber: string, riderId: string) => Promise<boolean>
  createMedicine: (input: NewMedicineInput) => Promise<string | null>
  updateMedicine: (id: string, patch: Partial<Medicine>) => Promise<boolean>
  deactivateMedicine: (id: string) => Promise<boolean>
  deleteMedicine: (id: string) => Promise<boolean>
  decidePrescription: (
    id: string,
    status: PrescriptionStatus,
    options?: { notes?: string; verifiedItems?: VerifiedRxItem[] },
  ) => Promise<boolean>
  setPharmacyOpen: (id: string, isOpen: boolean) => Promise<boolean>
  createPharmacy: (input: {
    code: string
    name: string
    address: string
    city?: string
    country?: string
    deliveryCities?: string[]
    openUntil: string
    phone?: string
    pharmacist?: string
    mapLat?: number
    mapLng?: number
    standardDelivery?: number
    expressDelivery?: number
    status?: StoreStatus
  }) => Promise<string | null>
  deletePharmacy: (id: string) => Promise<boolean>
  updatePharmacy: (id: string, patch: Partial<PharmacyLocation>) => Promise<boolean>
  toggleReminder: (id: string) => Promise<boolean>
  toggleCampaign: (id: string) => Promise<boolean>
  redeemCare: (points: number) => Promise<boolean>
  sendMessage: (threadId: string, text: string) => Promise<boolean>
  markNoticesRead: () => Promise<boolean>
  updateSettings: (patch: Partial<SettingsState>) => Promise<boolean>
  recordPayout: (amount: number, note: string) => Promise<boolean>
  restock: (medicineId: string, quantity: number) => Promise<boolean>
}

const DashboardContext = createContext<DashboardContextValue | null>(null)
const THEME_KEY = 'hera-admin-theme'
const AUTH_ERROR = 'Sign in required'

function isAuthError(err: unknown) {
  return err instanceof Error && err.message === AUTH_ERROR
}

function errorText(err: unknown, fallback = 'Something went wrong') {
  return err instanceof Error && err.message ? err.message : fallback
}

/** crypto.randomUUID only exists on HTTPS/localhost, so fall back on plain HTTP. */
function makeId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  } catch {
    /* fall through */
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function readTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function DashboardProvider({ children }: { children: ReactNode }) {
  const api = useMemo(() => createPharmacyApi(), [])
  const [snapshot, setSnapshot] = useState<AdminSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [page, setPage] = useState<PageId>(() => pageFromHash())
  const [activeStoreId, setActiveStoreId] = useState<string | null>(() => workspaceFromHash() || null)
  const [signedIn, setSignedIn] = useState(() => Boolean(authToken()))
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [theme, setThemeState] = useState<Theme>(readTheme)
  const [currencyCode, setCurrencyCode] = useState<CurrencyCode>(() => getCurrencyConfig().code)
  const [cacheStatus, setCacheStatus] = useState<CacheStatusSnapshot>(() => getCacheStatus())
  const toastTimer = useRef<number[]>([])
  const autoStoreRef = useRef(false)
  const prefetchedScopeRef = useRef('')

  useEffect(() => subscribeCurrency(() => setCurrencyCode(getCurrencyConfig().code)), [])
  useEffect(() => subscribeCacheStatus(setCacheStatus), [])

  const portalLock = signedIn ? getPortalLock() : null
  const isStorePortal = Boolean(snapshot && (snapshot.admin.roleKey !== 'ADMIN' || portalLock?.mode === 'store'))

  const visiblePharmacies = useMemo(() => {
    if (!snapshot) return []
    if (portalLock?.mode === 'store') {
      return snapshot.pharmacies.filter((item) => item.id === portalLock.storeId)
    }
    if (snapshot.admin.roleKey === 'ADMIN') return snapshot.pharmacies
    const assigned = snapshot.admin.assignedStoreIds
    if (!assigned?.length) return []
    return snapshot.pharmacies.filter((item) => assigned.includes(item.id))
  }, [snapshot, portalLock?.mode, portalLock?.storeId])

  const filteredSnapshot = useMemo(() => {
    if (!snapshot) return null
    if (visiblePharmacies.length === snapshot.pharmacies.length) return snapshot
    const visibleIds = new Set(visiblePharmacies.map((item) => item.id))
    return {
      ...snapshot,
      pharmacies: visiblePharmacies,
      medicines: snapshot.medicines.filter((item) => !item.storeId || visibleIds.has(item.storeId)),
      orders: snapshot.orders.filter((item) => visibleIds.has(item.pharmacyId)),
      prescriptions: snapshot.prescriptions.filter((item) => visibleIds.has(item.pharmacyId)),
      locations: snapshot.locations.filter((item) => visibleIds.has(item.pharmacyId)),
    }
  }, [snapshot, visiblePharmacies])

  const activeStore = filteredSnapshot?.pharmacies.find((item) => item.id === activeStoreId) ?? null

  const toast = useCallback((text: string) => {
    const id = makeId()
    setToasts((current) => [...current, { id, text }])
    const timer = window.setTimeout(() => {
      setToasts((current) => current.filter((item) => item.id !== id))
      toastTimer.current = toastTimer.current.filter((item) => item !== timer)
    }, 2800)
    toastTimer.current.push(timer)
  }, [])

  /** Clears the session. Used by sign out and when the token expires mid-session. */
  const expireSession = useCallback(() => {
    setAuthToken('')
    setPortalLock(null)
    setSnapshot(null)
    setActiveStoreId(null)
    setToasts([])
    autoStoreRef.current = false
    setSignedIn(false)
  }, [])

  const reload = useCallback(async () => {
    const next = await api.getSnapshot()
    setAppCurrency(
      next.currencyConfig ??
        next.settings?.currencyConfig ??
        next.settings?.currency ??
        next.mobileConfig?.currencyConfig ??
        next.mobileConfig?.currencyCode ??
        next.mobileConfig?.currency ??
        'PKR',
    )
    setSnapshot(next)
    setError('')
    return next
  }, [api])

  // Live auto-refresh so new orders placed from the mobile app appear automatically
  useEffect(() => {
    if (!signedIn) return
    let busy = false

    const syncNow = () => {
      if (busy || document.visibilityState === 'hidden') return
      busy = true
      api
        .getSnapshot()
        .then((next) => {
          setAppCurrency(
            next.currencyConfig ??
              next.settings?.currencyConfig ??
              next.settings?.currency ??
              next.mobileConfig?.currencyConfig ??
              next.mobileConfig?.currencyCode ??
              next.mobileConfig?.currency ??
              'PKR',
          )
          setSnapshot(next)
          setError('')
        })
        .catch(() => undefined)
        .finally(() => {
          busy = false
        })
    }

    const interval = window.setInterval(syncNow, 4000)
    const onFocus = () => syncNow()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncNow()
    }

    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [api, signedIn])

  useEffect(() => {
    if (!signedIn) {
      setLoading(false)
      prefetchedScopeRef.current = ''
      return
    }
    let cancel = false
    const scope = currentCacheScope()

    // Hydrate cached snapshot immediately so browser refreshes while offline still show real data
    void readCachedEntry<AdminSnapshot>(scope, '/admin/snapshot').then((cached) => {
      if (cancel || !cached?.data) return
      setSnapshot((current) => current ?? cached.data)
      setLoading(false)
    })

    api
      .getSnapshot()
      .then((next) => {
        if (cancel) return
        setAppCurrency(
          next.currencyConfig ??
            next.settings?.currencyConfig ??
            next.settings?.currency ??
            next.mobileConfig?.currencyConfig ??
            next.mobileConfig?.currencyCode ??
            next.mobileConfig?.currency ??
            'PKR',
        )
        setSnapshot(next)
        setError('')
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (cancel) return
        if (isAuthError(err)) expireSession()
        setSnapshot((current) => {
          if (!current) setError(errorText(err, 'Could not load the dashboard'))
          return current
        })
        setLoading(false)
      })

    const onReconnect = () => {
      setOnlineHint(true)
      void reload().catch(() => undefined)
    }
    window.addEventListener('online', onReconnect)

    return () => {
      cancel = true
      window.removeEventListener('online', onReconnect)
    }
  }, [api, signedIn, expireSession, reload])

  // Background prefetch of core module endpoints once snapshot is loaded online
  useEffect(() => {
    if (!signedIn || !snapshot || !cacheStatus.online) return
    const targetStoreId = activeStoreId || snapshot.pharmacies[0]?.id || ''
    const prefetchKey = `${currentCacheScope()}:${targetStoreId}`
    if (!targetStoreId || prefetchedScopeRef.current === prefetchKey) return
    prefetchedScopeRef.current = prefetchKey

    const timer = window.setTimeout(() => {
      const qsStore = `storeId=${encodeURIComponent(targetStoreId)}`
      const targets = [
        '/admin/categories',
        `/admin/products?page=1&pageSize=25&sort=name_asc&${qsStore}`,
        `/admin/reports?${qsStore}&pageSize=50`,
        `/admin/erp/intelligence/inventory-forecast?${qsStore}`,
        `/admin/purchasing/suppliers?${qsStore}`,
        `/admin/purchasing/purchases?${qsStore}`,
        `/admin/riders?${qsStore}`,
        `/admin/erp/khata/accounts?${qsStore}`,
      ]
      if (!isStorePortal && snapshot.admin.roleKey === 'ADMIN') {
        targets.push('/admin/companies', '/admin/audit-log?page=1&limit=50')
      }
      targets.forEach((p) => {
        void prefetchGet(p)
      })
    }, 600)

    return () => window.clearTimeout(timer)
  }, [signedIn, snapshot, cacheStatus.online, activeStoreId, isStorePortal])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      /* storage unavailable (private mode) */
    }
  }, [theme])

  useEffect(() => {
    const syncHash = () => {
      setPage(pageFromHash())
      setActiveStoreId(workspaceFromHash() || null)
    }
    window.addEventListener('popstate', syncHash)
    window.addEventListener('hashchange', syncHash)
    return () => {
      window.removeEventListener('popstate', syncHash)
      window.removeEventListener('hashchange', syncHash)
    }
  }, [])

  useEffect(() => {
    return () => {
      toastTimer.current.forEach((timer) => window.clearTimeout(timer))
    }
  }, [])

  useEffect(() => {
    if (!activeStoreId || !filteredSnapshot) return
    if (!filteredSnapshot.pharmacies.some((item) => item.id === activeStoreId)) {
      setActiveStoreId(null)
      const hash = buildHash(page, '', '')
      if (window.location.hash !== hash) history.replaceState(null, '', hash)
    }
  }, [activeStoreId, filteredSnapshot, page])

  const go = useCallback((next: PageId, search = '') => {
    setPage(next)
    const hash = buildHash(next, search, activeStoreId ?? '')
    if (window.location.hash !== hash) {
      history.pushState(null, '', hash)
      window.dispatchEvent(new Event('hashchange'))
    }
    void reload().catch(() => undefined)
  }, [activeStoreId, reload])

  const openStore = useCallback((id: string, nextPage: PageId = 'overview') => {
    const lock = getPortalLock()
    if (lock?.mode === 'store' && id !== lock.storeId) return
    setActiveStoreId(id)
    setPage(nextPage)
    const hash = buildHash(nextPage, '', id)
    if (window.location.hash !== hash) {
      history.pushState(null, '', hash)
      window.dispatchEvent(new Event('hashchange'))
    }
    void reload().catch(() => undefined)
  }, [reload])

  const exitStore = useCallback(() => {
    if (isStorePortal) return
    setActiveStoreId(null)
    setPage('pharmacies')
    const hash = buildHash('pharmacies')
    if (window.location.hash !== hash) {
      history.pushState(null, '', hash)
      window.dispatchEvent(new Event('hashchange'))
    }
  }, [isStorePortal])

  useEffect(() => {
    if (!filteredSnapshot) return
    if (isStorePortal) {
      if (visiblePharmacies.length === 0) {
        if (activeStoreId !== null) setActiveStoreId(null)
        return
      }
      const isValidActive = activeStoreId && visiblePharmacies.some((item) => item.id === activeStoreId)
      if (!isValidActive) {
        const id = visiblePharmacies[0].id
        autoStoreRef.current = true
        setActiveStoreId(id)
        const nextPage = pageFromHash()
        setPage(nextPage)
        const hash = buildHash(nextPage, '', id)
        if (window.location.hash !== hash) history.replaceState(null, '', hash)
      }
      return
    }
    if (activeStoreId || autoStoreRef.current) return
    const assigned = filteredSnapshot.admin.assignedStoreIds
    if (assigned?.length === 1 && filteredSnapshot.pharmacies.some((item) => item.id === assigned[0])) {
      autoStoreRef.current = true
      const id = assigned[0]
      setActiveStoreId(id)
      const nextPage = pageFromHash()
      setPage(nextPage)
      const hash = buildHash(nextPage, '', id)
      if (window.location.hash !== hash) history.replaceState(null, '', hash)
    }
  }, [filteredSnapshot, visiblePharmacies, activeStoreId, isStorePortal])

  const run = useCallback(
    async (task: (client: PharmacyAdminApi) => Promise<void>, success: string) => {
      // Step 1: the action itself. If this fails, nothing was saved.
      try {
        await task(api)
      } catch (err) {
        if (isAuthError(err)) expireSession()
        toast(errorText(err))
        return false
      }
      // Step 2: refresh the list. The action already succeeded, so never report failure here
      // (otherwise the user retries and e.g. restocks twice).
      try {
        await reload()
        toast(success)
      } catch (err) {
        if (isAuthError(err)) {
          expireSession()
          return true
        }
        toast(`${success}, but the list could not refresh. Please reload the page.`)
      }
      return true
    },
    [api, reload, toast, expireSession],
  )

  const value = useMemo<DashboardContextValue>(
    () => ({
      snapshot: filteredSnapshot,
      loading,
      error,
      theme,
      page,
      activeStoreId,
      activeStore,
      isStorePortal,
      cacheStatus,
      signedIn,
      remote: usesRemoteApi(),
      currencyCode,
      toasts,
      go,
      openStore,
      exitStore,
      setTheme: setThemeState,
      toggleTheme: () => setThemeState((current) => (current === 'light' ? 'dark' : 'light')),
      signIn: async (
        email: string,
        password: string,
        options?: { portalMode?: 'admin' | 'store'; storeId?: string },
      ) => {
        try {
          await loginRequest(email, password, options)
          if (options?.portalMode === 'store' && options.storeId) {
            setActiveStoreId(options.storeId)
          }
          setError('')
          setLoading(true)
          setSignedIn(true)
          return true
        } catch (err) {
          toast(errorText(err, 'Sign in failed'))
          return false
        }
      },
      signOut: expireSession,
      reload,
      notify: toast,
      run,
      updateOrderStatus: (id, status) => run((client) => client.updateOrderStatus(id, status), 'Order updated'),
      assignOrderRider: (orderNumber, riderId) =>
        run((client) => client.assignOrderRider(orderNumber, riderId), 'Rider assigned'),
      createMedicine: async (input) => {
        let id: string
        try {
          const created = await api.createMedicine(input)
          if (!created?.id) {
            toast('Medicine was not saved')
            return null
          }
          id = created.id
        } catch (err) {
          if (isAuthError(err)) expireSession()
          toast(errorText(err))
          return null
        }
        // The medicine is saved. A failed refresh must not look like a failed save,
        // or the user adds it again and creates a duplicate.
        try {
          await reload()
          toast('Medicine added')
        } catch (err) {
          if (isAuthError(err)) {
            expireSession()
            return id
          }
          toast('Medicine added, but the list could not refresh. Please reload the page.')
        }
        return id
      },
      updateMedicine: (id, patch) => run((client) => client.updateMedicine(id, patch), 'Medicine updated'),
      deactivateMedicine: (id) => run((client) => client.deactivateMedicine(id), 'Medicine deactivated'),
      deleteMedicine: (id) => run((client) => client.deleteMedicine(id), 'Medicine deleted'),
      decidePrescription: (id, status, options) =>
        run(
          (client) => client.decidePrescription(id, status, options),
          status === 'rejected' ? 'Prescription rejected' : status === 'needs_clearer_photo' ? 'Asked for a clearer photo' : 'Prescription updated',
        ),
      setPharmacyOpen: (id, isOpen) =>
        run((client) => client.setPharmacyOpen(id, isOpen), isOpen ? 'Store is open' : 'Store is closed'),
      createPharmacy: async (input) => {
        try {
          const created = await api.createPharmacy(input)
          if (!created?.id) {
            toast('Store was not saved')
            return null
          }
          const next = await reload()
          const confirmed = next.pharmacies.some((item) => item.id === created.id)
          if (!confirmed) {
            toast('Store save could not be confirmed. Refresh and try again.')
            return null
          }
          toast(input.status === 'draft' ? 'Draft store saved' : 'Store added')
          return created.id
        } catch (err) {
          if (isAuthError(err)) expireSession()
          toast(errorText(err, 'Could not add store'))
          return null
        }
      },
      deletePharmacy: (id) => run((client) => client.deletePharmacy(id), 'Store removed'),
      updatePharmacy: (id, patch) => run((client) => client.updatePharmacy(id, patch), 'Store details saved'),
      toggleReminder: (id) => run((client) => client.toggleReminder(id), 'Reminder updated'),
      toggleCampaign: (id) => run((client) => client.toggleCampaign(id), 'Campaign updated'),
      redeemCare: (points) => run((client) => client.redeemCare(points), 'Care points redeemed'),
      sendMessage: (threadId, text) => run((client) => client.sendMessage(threadId, text), 'Message sent'),
      markNoticesRead: () => run((client) => client.markNoticesRead(), 'Notifications cleared'),
      updateSettings: (patch) => run((client) => client.updateSettings(patch), 'Settings saved'),
      recordPayout: (amount, note) => run((client) => client.recordPayout(amount, note), 'Payout recorded'),
      restock: (medicineId, quantity) => run((client) => client.restock(medicineId, quantity), 'Stock updated'),
    }),
    [api, filteredSnapshot, loading, error, theme, page, activeStoreId, activeStore, signedIn, currencyCode, toasts, go, openStore, exitStore, reload, run, toast, expireSession],
  )

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>
}

export function useDashboard() {
  const context = useContext(DashboardContext)
  if (!context) throw new Error('useDashboard must be used inside DashboardProvider')
  return context
}