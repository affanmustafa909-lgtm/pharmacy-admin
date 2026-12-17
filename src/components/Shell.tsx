import { Component, lazy, Suspense, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft,
  BarChart3,
  Bell,
  Bike,
  Building2,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard,
  Grid,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Pill,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import { ALL_ECOSYSTEM_MODULES } from '../ecosystemCatalog'
import { ERP_SIDEBAR_GROUPS, type SidebarSubItem } from '../erpNav'
import { expiryState } from '../lib/expiry-Status'
import { money } from '../lib/format'
import { fetchPublicStores } from '../services/http'
import { setOnlineHint } from '../services/offlineCache'
import type { PageId } from '../types'
import { ModuleUnavailablePage } from '../pages/ModuleUnavailable'
import { OverviewPage } from '../pages/Overview'

const AllModulesPage = lazy(() => import('../pages/AllModules').then((m) => ({ default: m.AllModulesPage })))
const AuditPage = lazy(() => import('../pages/Audit').then((m) => ({ default: m.AuditPage })))
const CompaniesPage = lazy(() => import('../pages/Companies').then((m) => ({ default: m.CompaniesPage })))
const ControlledDrugsPage = lazy(() => import('../pages/ControlledDrugs').then((m) => ({ default: m.ControlledDrugsPage })))
const CustomersPage = lazy(() => import('../pages/Customers').then((m) => ({ default: m.CustomersPage })))
const DoctorCRMPage = lazy(() => import('../pages/DoctorCRM').then((m) => ({ default: m.DoctorCRMPage })))
const ExpiryReportsPage = lazy(() => import('../pages/ExpiryReports').then((m) => ({ default: m.ExpiryReportsPage })))
const AccountingHubPage = lazy(() => import('../pages/FinanceHub').then((m) => ({ default: m.AccountingHubPage })))
const BankManagementPage = lazy(() => import('../pages/FinanceHub').then((m) => ({ default: m.BankManagementPage })))
const CashManagementPage = lazy(() => import('../pages/FinanceHub').then((m) => ({ default: m.CashManagementPage })))
const ChartOfAccountsPage = lazy(() => import('../pages/FinanceHub').then((m) => ({ default: m.ChartOfAccountsPage })))
const ExpensesPage = lazy(() => import('../pages/FinanceHub').then((m) => ({ default: m.ExpensesPage })))
const FinancialStatementsPage = lazy(() => import('../pages/FinanceHub').then((m) => ({ default: m.FinancialStatementsPage })))
const JournalsPage = lazy(() => import('../pages/FinanceHub').then((m) => ({ default: m.JournalsPage })))
const PayablesPage = lazy(() => import('../pages/FinanceHub').then((m) => ({ default: m.PayablesPage })))
const ReceivablesPage = lazy(() => import('../pages/FinanceHub').then((m) => ({ default: m.ReceivablesPage })))
const KhataPage = lazy(() => import('../pages/Khata').then((m) => ({ default: m.KhataPage })))
const MedicinesPage = lazy(() => import('../pages/Medicines').then((m) => ({ default: m.MedicinesPage })))
const MessagesPage = lazy(() => import('../pages/Messages').then((m) => ({ default: m.MessagesPage })))
const MobileAppPage = lazy(() => import('../pages/MobileApp').then((m) => ({ default: m.MobileAppPage })))
const OrdersPage = lazy(() => import('../pages/Orders').then((m) => ({ default: m.OrdersPage })))
const ParallelPage = lazy(() => import('../pages/Parallel').then((m) => ({ default: m.ParallelPage })))
const PaymentsPage = lazy(() => import('../pages/Payments').then((m) => ({ default: m.PaymentsPage })))
const PharmaciesPage = lazy(() => import('../pages/Pharmacies').then((m) => ({ default: m.PharmaciesPage })))
const POSBillingPage = lazy(() => import('../pages/POSBilling').then((m) => ({ default: m.POSBillingPage })))
const PrescriptionsPage = lazy(() => import('../pages/Prescriptions').then((m) => ({ default: m.PrescriptionsPage })))
const PrintingPage = lazy(() => import('../pages/Printing').then((m) => ({ default: m.PrintingPage })))
const PurchasingPage = lazy(() => import('../pages/Purchasing').then((m) => ({ default: m.PurchasingPage })))
const RackLocationsPage = lazy(() => import('../pages/RackLocations').then((m) => ({ default: m.RackLocationsPage })))
const RemindersPage = lazy(() => import('../pages/Reminders').then((m) => ({ default: m.RemindersPage })))
const ReportsPage = lazy(() => import('../pages/Reports').then((m) => ({ default: m.ReportsPage })))
const ReviewsPage = lazy(() => import('../pages/Reviews').then((m) => ({ default: m.ReviewsPage })))
const RidersPage = lazy(() => import('../pages/Riders').then((m) => ({ default: m.RidersPage })))
const RiderDutyPage = lazy(() => import('../pages/RiderDuty').then((m) => ({ default: m.RiderDutyPage })))
const SalesReturnsPage = lazy(() => import('../pages/SalesReturns').then((m) => ({ default: m.SalesReturnsPage })))
const ScannerPage = lazy(() => import('../pages/Scanner').then((m) => ({ default: m.ScannerPage })))
const SettingsPage = lazy(() => import('../pages/Settings').then((m) => ({ default: m.SettingsPage })))
const ShiftsPage = lazy(() => import('../pages/Shifts').then((m) => ({ default: m.ShiftsPage })))
const TaxReportsPage = lazy(() => import('../pages/TaxReports').then((m) => ({ default: m.TaxReportsPage })))
const TeamAccessPage = lazy(() => import('../pages/TeamAccess').then((m) => ({ default: m.TeamAccessPage })))

const PAGES: Record<PageId, ComponentType> = {
  overview: OverviewPage,
  orders: OrdersPage,
  payments: PaymentsPage,
  medicines: MedicinesPage,
  scanner: ScannerPage,
  reviews: ReviewsPage,
  purchasing: PurchasingPage,
  prescriptions: PrescriptionsPage,
  customers: CustomersPage,
  pharmacies: PharmaciesPage,
  riders: RidersPage,
  'rider-duty': RiderDutyPage,
  team: TeamAccessPage,
  parallel: ParallelPage,
  reminders: RemindersPage,
  mobile: MobileAppPage,
  reports: ReportsPage,
  audit: AuditPage,
  messages: MessagesPage,
  settings: SettingsPage,
  pos: POSBillingPage,
  companies: CompaniesPage,
  'expiry-reports': ExpiryReportsPage,
  controlled: ControlledDrugsPage,
  printing: PrintingPage,
  'sales-returns': SalesReturnsPage,
  'rack-shelf-bin': RackLocationsPage,
  shifts: ShiftsPage,
  khata: KhataPage,
  'accounting-hub': AccountingHubPage,
  'chart-of-accounts': ChartOfAccountsPage,
  cash: CashManagementPage,
  bank: BankManagementPage,
  receivables: ReceivablesPage,
  payables: PayablesPage,
  expenses: ExpensesPage,
  'journal-vouchers': JournalsPage,
  'pl-tb-bs': FinancialStatementsPage,
  'doctor-crm': DoctorCRMPage,
  'tax-reports': TaxReportsPage,
}

const GROUP_ICONS: Record<string, typeof LayoutDashboard> = {
  'business-mgmt': LayoutDashboard,
  'pharmacy-ops': ShoppingBag,
  'rider-delivery': Bike,
  'inventory-purchasing': Pill,
  'finance-accounting': CreditCard,
  'reports-analytics': BarChart3,
  'staff-admin': Settings,
}

function findUnavailableByHash(hash: string): SidebarSubItem | null {
  if (!hash.startsWith('#module-')) return null
  const id = hash.slice('#module-'.length).split('?')[0]
  for (const g of ERP_SIDEBAR_GROUPS) {
    const found = g.items.find((i) => i.id === id && i.page === 'module-unavailable')
    if (found) return found
  }
  return null
}

type Panel = 'notices' | 'activity' | 'user' | 'search' | 'branches' | 'runtime' | null

class PageErrorBoundary extends Component<
  { pageKey: string; onReturnOverview: () => void; children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Could not load this page' }
  }

  componentDidUpdate(prevProps: { pageKey: string }) {
    if (prevProps.pageKey !== this.props.pageKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' })
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="card">
          <h2>Page Unavailable Offline</h2>
          <p className="sub">
            {!navigator.onLine
              ? 'This module bundle was not opened while online. Reconnect to load it, or return to a cached module.'
              : this.state.message}
          </p>
          <div className="btn-row mt">
            <button type="button" className="btn" onClick={this.props.onReturnOverview}>
              Return to Overview
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

export function Shell() {
  const dash = useDashboard()
  const [panel, setPanel] = useState<Panel>(null)
  const [activityFilter, setActivityFilter] = useState<'all' | 'orders' | 'inventory' | 'riders'>('all')
  const [zoomPct, setZoomPct] = useState<number>(100)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    'business-mgmt': true,
    'pharmacy-ops': false,
    'rider-delivery': false,
    'inventory-purchasing': false,
    'finance-accounting': false,
    'reports-analytics': false,
    'staff-admin': false,
  })
  const [activeSubId, setActiveSubId] = useState<string>(() =>
    window.location.hash.startsWith('#modules') ? 'all-modules' : 'dashboard',
  )
  const [viewMode, setViewMode] = useState<'page' | 'modules' | 'unavailable'>(() => {
    const h = window.location.hash
    if (h.startsWith('#modules')) return 'modules'
    if (findUnavailableByHash(h)) return 'unavailable'
    return 'page'
  })
  const [unavailableItem, setUnavailableItem] = useState<SidebarSubItem | null>(() =>
    findUnavailableByHash(window.location.hash),
  )
  const navHistoryRef = useRef<string[]>([window.location.hash || '#overview'])
  const [query, setQuery] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [signingIn, setSigningIn] = useState(false)
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))

  const {
    snapshot,
    page,
    go,
    theme,
    setTheme,
    signOut,
    signedIn,
    signIn,
    loading,
    error,
    reload,
    toasts,
    markNoticesRead,
    activeStore,
    activeStoreId,
    isStorePortal,
    cacheStatus,
    openStore,
    exitStore,
    currencyCode,
  } = dash

  const inStore = Boolean(activeStoreId && activeStore)
  const isSuperAdmin = !isStorePortal && snapshot?.admin.roleKey === 'ADMIN'
  const canSwitchBranches = isSuperAdmin || (snapshot?.pharmacies.length ?? 0) > 1
  const SUPER_ADMIN_ONLY_PAGES = new Set<PageId>([
    'pharmacies',
    'companies',
    'accounting-hub',
    'journal-vouchers',
    'chart-of-accounts',
    'pl-tb-bs',
    'tax-reports',
    'mobile',
    'audit',
    'settings',
  ])
  const [storeLoginMode, setStoreLoginMode] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    (window.location.hash.startsWith('#store-login') || window.location.pathname === '/store-login'),
  )
  const [publicStores, setPublicStores] = useState<Array<{ id: string; code: string; name: string; status: string }>>([])
  const [selectedLoginStoreId, setSelectedLoginStoreId] = useState('')

  useEffect(() => {
    if (signedIn || !storeLoginMode) return
    let cancelled = false
    fetchPublicStores()
      .then((stores) => {
        if (cancelled) return
        setPublicStores(stores)
        setSelectedLoginStoreId((prev) =>
          prev && stores.some((s) => s.id === prev) ? prev : stores[0]?.id ?? '',
        )
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [signedIn, storeLoginMode])

  useEffect(() => {
    if (!signedIn || !storeLoginMode || !snapshot || activeStoreId) return
    const target = snapshot.pharmacies.find((p) => p.status === 'active') ?? snapshot.pharmacies[0]
    if (target) {
      openStore(target.id, 'overview')
      setStoreLoginMode(false)
    }
  }, [activeStoreId, openStore, signedIn, snapshot, storeLoginMode])

  useEffect(() => {
    const onOnline = () => {
      setOnline(true)
      setOnlineHint(true)
    }
    const onOffline = () => {
      setOnline(false)
      setOnlineHint(false)
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  useEffect(() => {
    setPanel(null)
    setMobileNavOpen(false)
    const h = window.location.hash
    if (h.startsWith('#modules')) {
      setViewMode('modules')
      setUnavailableItem(null)
      setActiveSubId('all-modules')
    } else if (h.startsWith('#module-')) {
      const found = findUnavailableByHash(h)
      if (found) {
        setUnavailableItem(found)
        setViewMode('unavailable')
        setActiveSubId(found.id)
      }
    } else {
      setViewMode('page')
      setUnavailableItem(null)
    }
  }, [page])

  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash || '#overview'
      const stack = navHistoryRef.current
      if (stack[stack.length - 1] !== h) {
        if (stack.length >= 2 && stack[stack.length - 2] === h) {
          stack.pop()
        } else {
          stack.push(h)
          if (stack.length > 40) stack.shift()
        }
      }
      if (h.startsWith('#modules')) {
        setViewMode('modules')
        setUnavailableItem(null)
        setActiveSubId('all-modules')
      } else if (h.startsWith('#module-')) {
        const found = findUnavailableByHash(h)
        if (found) {
          setUnavailableItem(found)
          setViewMode('unavailable')
          setActiveSubId(found.id)
        }
      } else {
        setViewMode('page')
        setUnavailableItem(null)
      }
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('popstate', onHash)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('popstate', onHash)
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      if (event.key === 'Escape') setPanel(null)
      if (!typing && event.key === '/') {
        event.preventDefault()
        setPanel('search')
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPanel('search')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const results = useMemo(() => {
    if (!snapshot) return []
    const q = query.trim().toLowerCase()
    if (!q) return []
    const items: { id: string; group: string; title: string; meta: string; page: PageId; search?: string }[] = []
    snapshot.orders.forEach((order) => {
      if (`${order.id} ${order.customerName} ${order.itemSummary}`.toLowerCase().includes(q)) {
        items.push({ id: order.id, group: 'Orders', title: order.id, meta: `${order.customerName} · ${order.itemSummary}`, page: 'orders' })
      }
    })
    snapshot.medicines.forEach((medicine) => {
      if (`${medicine.name} ${medicine.sku}`.toLowerCase().includes(q)) {
        items.push({ id: medicine.id, group: 'Medicines', title: medicine.name, meta: medicine.sku, page: 'medicines' })
      }
    })
    snapshot.customers.forEach((customer) => {
      if (`${customer.name} ${customer.email}`.toLowerCase().includes(q)) {
        items.push({ id: customer.id, group: 'Customers', title: customer.name, meta: customer.email, page: 'customers', search: `customer=${customer.id}` })
      }
    })
    if (isSuperAdmin) {
      snapshot.pharmacies.forEach((pharmacy) => {
        if (pharmacy.name.toLowerCase().includes(q)) {
          items.push({ id: pharmacy.id, group: 'Stores', title: pharmacy.name, meta: pharmacy.address, page: 'pharmacies' })
        }
      })
    }
    return items.slice(0, 12)
  }, [query, snapshot])

  if (!signedIn) {
    const selectedLoginStore = publicStores.find((s) => s.id === selectedLoginStoreId)
    return (
      <div className="signed" data-portal={storeLoginMode ? 'store' : 'super'}>
        <div className="signed-glow" aria-hidden="true" />
        <div className="signed-grid" aria-hidden="true" />
        <div className="signed-shell">
          <aside className="signed-hero">
            <div className="signed-hero-mark">{storeLoginMode ? 'S' : 'H'}</div>
            <p className="signed-kicker">{storeLoginMode ? 'Hera Store Portal' : 'Hera Super Admin ERP'}</p>
            <h1 className="signed-brand">hera.</h1>
            <p className="signed-lead">
              {storeLoginMode
                ? 'Dedicated single-branch workspace for pharmacy managers, pharmacists, and counter staff.'
                : 'Manage all branches, global finance, medicines, scanner verification, and operations from one desk.'}
            </p>
            <ul className="signed-points">
              {storeLoginMode ? (
                <>
                  <li>Locked to your assigned pharmacy branch only</li>
                  <li>POS billing, prescriptions, stock &amp; rider dispatch</li>
                  <li>Real-time branch shift &amp; Khata reconciliation</li>
                </>
              ) : (
                <>
                  <li>Multi-branch oversight across all Hera pharmacies</li>
                  <li>Global accounting, Chart of Accounts &amp; tax reports</li>
                  <li>Staff role management, audit logs &amp; app settings</li>
                </>
              )}
            </ul>
          </aside>
          <form
            className="signed-card"
            onSubmit={(event) => {
              event.preventDefault()
              setSigningIn(true)
              void signIn(
                email.trim(),
                password,
                storeLoginMode
                  ? { portalMode: 'store', storeId: selectedLoginStoreId }
                  : { portalMode: 'admin' },
              ).finally(() => setSigningIn(false))
            }}
          >
            <div className="signed-mode-tabs" role="tablist" aria-label="Portal login mode">
              <button
                type="button"
                role="tab"
                aria-selected={!storeLoginMode}
                className={!storeLoginMode ? 'signed-mode-tab is-active' : 'signed-mode-tab'}
                onClick={() => {
                  setStoreLoginMode(false)
                  window.location.hash = '#overview'
                }}
              >
                Super Admin ERP
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={storeLoginMode}
                className={storeLoginMode ? 'signed-mode-tab is-active' : 'signed-mode-tab'}
                onClick={() => {
                  setStoreLoginMode(true)
                  window.location.hash = '#store-login'
                }}
              >
                Store Portal
              </button>
            </div>
            <p className="signed-card-kicker">{storeLoginMode ? 'Single-branch store access' : 'Global executive access'}</p>
            <h2>{storeLoginMode ? 'Store Portal Sign In' : 'Super Admin Sign In'}</h2>
            <p className="signed-card-sub">
              {storeLoginMode
                ? 'Select your pharmacy branch and sign in with your branch account.'
                : 'Sign in for full multi-branch ERP control, or use your store account.'}
            </p>
            {storeLoginMode ? (
              <label className="field signed-field">
                <span>Pharmacy Branch</span>
                <select
                  value={selectedLoginStoreId}
                  onChange={(event) => setSelectedLoginStoreId(event.target.value)}
                  required
                >
                  {publicStores.length === 0 ? (
                    <option value="">Loading branches…</option>
                  ) : (
                    publicStores.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.code})
                      </option>
                    ))
                  )}
                </select>
              </label>
            ) : null}
            <label className="field signed-field">
              <span>Email</span>
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" placeholder="you@hera.care" />
            </label>
            <label className="field signed-field">
              <span>Password</span>
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" placeholder="••••••••" />
            </label>
            <button className="signed-submit" type="submit" disabled={signingIn || (storeLoginMode && !selectedLoginStoreId)}>
              {signingIn
                ? 'Signing in…'
                : storeLoginMode
                  ? `Open ${selectedLoginStore?.code || 'Store'} Portal`
                  : 'Continue to ERP'}
            </button>
            <p className="signed-hint">
              {storeLoginMode
                ? 'Store Portal sessions are strictly locked to the selected branch.'
                : 'Use your Super Admin or Store Admin account.'}
            </p>
          </form>
        </div>
        <div className="toast-wrap" aria-live="polite">
          <AnimatePresence>
            {toasts.map((item) => (
              <motion.div key={item.id} className="toast" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                {item.text}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
    )
  }

  const unread = snapshot?.notices.filter((notice) => !notice.read).length ?? 0
  const Page = PAGES[page]

  const navigateToPage = (targetPage: PageId, subId = '', search = '') => {
    setViewMode('page')
    setUnavailableItem(null)
    if (subId) setActiveSubId(subId)
    go(targetPage, search)
  }

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }))
  }

  const openModulesView = () => {
    setActiveSubId('all-modules')
    setViewMode('modules')
    window.location.hash = activeStoreId ? `#modules?workspace=${encodeURIComponent(activeStoreId)}` : '#modules'
  }

  const handleBack = () => {
    if (navHistoryRef.current.length > 1) {
      window.history.back()
      return
    }
    if (viewMode === 'modules') {
      navigateToPage('overview', 'dashboard')
    } else {
      openModulesView()
    }
  }

  const openSubItem = (groupId: string, item: SidebarSubItem) => {
    setActiveSubId(item.id)
    setExpandedGroups((prev) => ({ ...prev, [groupId]: true }))
    if (item.page === 'module-unavailable') {
      setUnavailableItem(item)
      setViewMode('unavailable')
      window.location.hash = `#module-${item.id}`
      return
    }
    if (item.page === 'modules') {
      openModulesView()
      return
    }
    navigateToPage(item.page, item.id, item.search)
  }

  return (
    <div
      className={`erp-app ${sidebarCollapsed ? 'is-collapsed' : ''}`}
      data-portal={isStorePortal ? 'store' : 'super'}
    >
      {mobileNavOpen ? (
        <button
          type="button"
          className="erp-mobile-backdrop"
          aria-label="Close sidebar"
          onClick={() => setMobileNavOpen(false)}
        />
      ) : null}

      <aside className={`erp-sidebar ${mobileNavOpen ? 'open' : ''}`} aria-label="ERP Sidebar Navigation">
        <div className="erp-brand-bar">
          <div className="erp-brand-left">
            <div className="erp-logo-badge">
              {isStorePortal && activeStore ? activeStore.code?.slice(0, 2) || 'ST' : 'H'}
            </div>
            <div className="erp-brand-text">
              <strong title={activeStore ? activeStore.name : 'Hera Pharmacy'}>
                {activeStore ? activeStore.name : 'Hera Pharmacy'}
              </strong>
              <span>{isStorePortal ? `STORE PORTAL · ${activeStore?.code || 'BRANCH'}` : 'SUPER ADMIN ERP'}</span>
            </div>
          </div>
          <button
            type="button"
            className="erp-collapse-btn"
            aria-label="Collapse sidebar"
            onClick={() => {
              if (mobileNavOpen) setMobileNavOpen(false)
              else setSidebarCollapsed((c) => !c)
            }}
          >
            <X size={16} />
          </button>
        </div>

        <nav className="erp-sidebar-nav">
          {/* Top-level single entries */}
          <button
            type="button"
            className={`erp-nav-top ${viewMode === 'page' && page === 'overview' && activeSubId === 'dashboard' ? 'active' : ''}`}
            onClick={() => navigateToPage('overview', 'dashboard')}
          >
            <LayoutDashboard size={16} />
            <span>Dashboard</span>
          </button>

          <button
            type="button"
            className={`erp-nav-top ${panel === 'search' ? 'active' : ''}`}
            onClick={() => setPanel('search')}
          >
            <Search size={16} />
            <span>Find by Code</span>
            </button>

            <button
              type="button"
            className={`erp-nav-top ${viewMode === 'modules' ? 'active' : ''}`}
            onClick={openModulesView}
          >
            <Grid size={16} />
            <span>All Modules</span>
          </button>

          {isSuperAdmin ? (
            <button
              type="button"
              className={`erp-nav-top ${viewMode === 'page' && page === 'pharmacies' ? 'active' : ''}`}
              onClick={() => navigateToPage('pharmacies', 'branches')}
            >
              <Building2 size={16} />
              <span>Pharmacies</span>
            </button>
          ) : null}

          <div className="erp-nav-divider" />

          {/* Expandable parent groups & nested submenus */}
          {ERP_SIDEBAR_GROUPS.filter((g) => !g.ownerOnly || isSuperAdmin).map((group) => {
            const visibleItems = group.items.filter((i) => !i.ownerOnly || isSuperAdmin)
            const isExpanded = Boolean(expandedGroups[group.id])
            const GroupIcon = GROUP_ICONS[group.id] || SlidersHorizontal
            const hasActiveChild = visibleItems.some(
              (item) =>
                activeSubId === item.id &&
                ((viewMode === 'page' && item.page === page) ||
                  (viewMode === 'unavailable' && unavailableItem?.id === item.id)),
            )

              return (
              <div key={group.id} className={`erp-nav-group ${hasActiveChild ? 'has-active' : ''}`}>
                <button
                  type="button"
                  className={`erp-group-trigger ${hasActiveChild ? 'active' : ''}`}
                  aria-expanded={isExpanded}
                  onClick={() => toggleGroup(group.id)}
                >
                  <span className="erp-group-left">
                    <GroupIcon size={15} />
                    <span>{group.label}</span>
                  </span>
                  <span className="erp-group-right">
                    <span className="erp-group-count">{visibleItems.length}</span>
                    {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </span>
                </button>

                {isExpanded ? (
                  <div className="erp-submenu">
                    {visibleItems.map((item) => {
                      const isSubActive =
                        activeSubId === item.id &&
                        ((viewMode === 'page' && item.page === page) ||
                          (viewMode === 'unavailable' && unavailableItem?.id === item.id))
                return (
                  <button
                    key={item.id}
                    type="button"
                          className={`erp-sub-item ${isSubActive ? 'active' : ''} ${item.status === 'missing' ? 'is-missing' : ''}`}
                          onClick={() => openSubItem(group.id, item)}
                        >
                          <span className="erp-sub-dot" />
                          <span className="erp-sub-label">{item.label}</span>
                  </button>
                )
              })}
            </div>
                ) : null}
              </div>
            )
          })}
        </nav>

        {/* Bottom System Status area */}
        <div className="erp-sidebar-footer">
          <div className="erp-footer-brand">HERA PHARMACY</div>
          <div className="erp-sys-status">
            <span className={`erp-status-dot ${online && !error ? 'online' : 'offline'}`} />
            <strong>{online && !error ? 'Online' : error ? 'Sync paused' : 'Offline'}</strong>
            <span className="erp-sys-sep">·</span>
            <span className="erp-sys-meta">
              {!online || cacheStatus.servingCachedOffline
                ? 'Offline (Cached)'
                : loading || cacheStatus.syncing
                  ? 'Syncing…'
                  : cacheStatus.lastSyncAt
                    ? `Synced ${new Date(cacheStatus.lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : 'Live'}
            </span>
          </div>
        </div>
      </aside>

      <div className="erp-workspace" style={{ zoom: zoomPct / 100 }}>
        <header className="erp-topbar">
          <div className="erp-topbar-left">
            <button
              type="button"
              className="erp-icon-btn"
              aria-label="Toggle sidebar"
              onClick={() => {
                if (window.innerWidth <= 960) setMobileNavOpen((v) => !v)
                else setSidebarCollapsed((v) => !v)
              }}
            >
              <Menu size={17} />
            </button>

            <div className="erp-head-identity">
              <span className="erp-head-emblem">{activeStore ? activeStore.code?.slice(0, 2) || 'ST' : 'HP'}</span>
              <div className="erp-store-meta">
                <strong>{activeStore ? activeStore.name : 'Hera Pharmacy'}</strong>
                <span>
                  {activeStore ? activeStore.address : 'All Branches'}
                  <em className="erp-role-dot">·</em>
                  {isStorePortal ? 'Store Portal' : 'Super Admin'}
                </span>
              </div>
            </div>

              {inStore && isSuperAdmin ? (
              <button type="button" className="erp-pill-btn erp-pill-soft" onClick={exitStore}>
                <ArrowLeft size={13} /> All stores
              </button>
            ) : null}
          </div>

          <div className="erp-topbar-right">
            <button
              type="button"
              className="erp-search-pill"
              onClick={() => setPanel('search')}
              title="Find by code, SKU, order or patient"
            >
              <Search size={13} />
              <span>Quick find…</span>
              <kbd>⌘K</kbd>
            </button>

            {canSwitchBranches ? (
              <button
                type="button"
                className="erp-branch-pill"
                onClick={() => setPanel(panel === 'branches' ? null : 'branches')}
                title="Switch active pharmacy branch"
              >
                <Building2 size={13} />
                <span>{activeStore ? activeStore.name : 'All branches'}</span>
                <ChevronDown size={13} />
              </button>
            ) : (
              <span className="erp-branch-pill" title="Assigned pharmacy branch">
                <Building2 size={13} />
                <span>{activeStore ? activeStore.name : 'Unassigned'}</span>
              </span>
            )}

            <div className="erp-utility-capsule">
              <span
                className={`erp-live-pill ${online && !cacheStatus.servingCachedOffline ? 'ok' : 'warn'}`}
                title={
                  cacheStatus.lastSyncAt
                    ? `${online && !cacheStatus.servingCachedOffline ? 'Connected' : 'Offline — showing cached data'} · Last synced ${new Date(cacheStatus.lastSyncAt).toLocaleTimeString()}`
                    : online
                      ? 'Backend API connected'
                      : 'Offline — showing cached data'
                }
              >
                <span className="erp-live-dot" />
                {!online || cacheStatus.servingCachedOffline
                  ? 'Offline · Cached'
                  : cacheStatus.syncing
                    ? 'Syncing…'
                    : 'Live'}
              </span>

              <span className="erp-capsule-sep" />

              <div className="erp-zoom-segmented" role="group" aria-label="Workspace zoom">
                <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => setZoomPct((z) => Math.max(80, z - 10))}>
                  −
                </button>
                <span className="erp-zoom-label">{zoomPct}%</span>
                <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => setZoomPct((z) => Math.min(120, z + 10))}>
                  +
                </button>
              </div>

              <span className="erp-capsule-sep" />

              <button
                type="button"
                className="erp-capsule-btn"
                title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
                aria-label="Toggle theme"
                onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              >
                {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
              </button>

              <button
                type="button"
                className="erp-capsule-btn erp-bell-btn"
                title="Alerts & notifications"
                aria-label="Alerts"
                onClick={() => {
                  const next = panel === 'notices' ? null : 'notices'
                  setPanel(next)
                  if (next === 'notices') markNoticesRead()
                }}
              >
                <Bell size={14} />
                {unread ? <span className="erp-alert-count">{unread}</span> : null}
              </button>

              <button
                type="button"
                className="erp-capsule-btn erp-runtime-btn"
                title="Module runtime & system health"
                onClick={() => setPanel(panel === 'runtime' ? null : 'runtime')}
              >
                <Grid size={13} />
                <span>Runtime</span>
              </button>
            </div>

            <button
              type="button"
              className="erp-user-pill"
              onClick={() => setPanel(panel === 'user' ? null : 'user')}
              title="Account & quick links"
            >
              <span className="erp-user-avatar">
                {(snapshot?.admin.name ?? 'AD').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
              </span>
              <span className="erp-user-name">{snapshot?.admin.name.split(' ')[0] ?? 'Admin'}</span>
              <ChevronDown size={12} />
            </button>

            <button
              type="button"
              className="erp-icon-btn danger-ghost"
              title="Sign out"
              aria-label="Sign out"
              onClick={signOut}
            >
              <LogOut size={15} />
            </button>
          </div>
        </header>

        <main className="erp-main">
            {error ? (
            <div className="banner">
              <div>
                <strong>Sync paused</strong>
                <div className="sub">{error}</div>
              </div>
              <button className="btn-soft" type="button" onClick={reload}>
                <RefreshCw size={14} /> Retry
              </button>
            </div>
          ) : null}

          {!online || cacheStatus.servingCachedOffline ? (
            <div className="erp-offline-banner no-print" role="status">
              <span>
                <strong>Offline mode</strong> — displaying previously cached real data
                {cacheStatus.lastSyncAt
                  ? ` (last synced ${new Date(cacheStatus.lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
                  : ''}. Changes require an internet connection.
              </span>
            </div>
          ) : null}

          {inStore && activeStore ? (
            <nav className="erp-store-subnav no-print" aria-label="Store workspace navigation">
              <span className="erp-store-subnav-badge">
                {activeStore.code || 'STORE'} {isStorePortal ? 'Store Portal' : 'Workspace'}
              </span>
              {(
                [
                  ['overview', 'Store Overview', 'dashboard'],
                  ['orders', 'Orders', 'orders'],
                  ['pos', 'POS Billing', 'pos-billing'],
                  ['medicines', 'Medicines', 'medicines'],
                  ['prescriptions', 'Prescriptions', 'prescriptions'],
                  ['riders', 'Riders', 'riders'],
                  ['shifts', 'Shifts', 'shifts'],
                ] as Array<[PageId, string, string]>
              ).map(([targetPage, label, subId]) => (
                <button
                  key={targetPage}
                  type="button"
                  className={viewMode === 'page' && page === targetPage ? 'chip is-on' : 'chip'}
                  onClick={() => navigateToPage(targetPage, subId)}
                >
                  {label}
                </button>
              ))}
              {isSuperAdmin ? (
                <button type="button" className="btn-soft" onClick={exitStore} style={{ marginLeft: 'auto' }}>
                  Exit Store
                </button>
              ) : null}
            </nav>
          ) : null}

          {snapshot && (viewMode !== 'page' || page !== 'overview') ? (
            <div className="erp-back-bar no-print">
              <button type="button" className="btn-soft erp-back-btn" onClick={handleBack}>
                <ArrowLeft size={14} />
                <span>Back</span>
              </button>
              <span className="sub">
                {viewMode === 'modules'
                  ? 'All Admin Modules'
                  : viewMode === 'unavailable' && unavailableItem
                    ? `All Modules / ${unavailableItem.label}`
                    : `Dashboard / ${page.replace(/-/g, ' ')}`}
              </span>
              </div>
            ) : null}

          {loading && !snapshot ? (
            <div className="card">
              <div className="skeleton" style={{ height: 22, width: '36%' }} />
              <div className="skeleton mt" style={{ height: 14, width: '62%' }} />
              <div className="skeleton mt" style={{ height: 240, width: '100%' }} />
            </div>
          ) : snapshot ? (
            <PageErrorBoundary
              pageKey={`${viewMode}:${page}:${activeStoreId ?? ''}`}
              onReturnOverview={() => navigateToPage('overview', 'dashboard')}
            >
            <Suspense
              fallback={
                <div className="card">
                  <div className="skeleton" style={{ height: 22, width: '36%' }} />
                  <div className="skeleton mt" style={{ height: 14, width: '62%' }} />
                  <div className="skeleton mt" style={{ height: 200, width: '100%' }} />
              </div>
              }
            >
              {!isSuperAdmin && snapshot.pharmacies.length === 0 ? (
                <div className="card">
                  <h2>No Pharmacy Branch Assigned</h2>
                  <p className="sub">
                    Your Store Admin account ({snapshot.admin.email}) is not currently assigned to an active pharmacy branch. Ask a Super Admin to assign your branch in Team &amp; Access.
                  </p>
                </div>
              ) : viewMode === 'modules' ? (
                <AllModulesPage
                  onSelectUnavailable={(item) => {
                    setUnavailableItem(item)
                    setViewMode('unavailable')
                    window.location.hash = `#module-${item.id}`
                  }}
                />
              ) : viewMode === 'unavailable' && unavailableItem ? (
                <ModuleUnavailablePage
                  item={unavailableItem}
                  onOpenAllModules={openModulesView}
                />
              ) : !isSuperAdmin && SUPER_ADMIN_ONLY_PAGES.has(page) ? (
                <div className="card">
                  <h2>Access Restricted</h2>
                  <p className="sub">
                    This global module is available only to Super Admin accounts. Your Store Admin workspace is scoped to {activeStore?.name || 'your assigned pharmacy branch'}.
                  </p>
                  <div className="btn-row mt">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => navigateToPage('overview', 'dashboard')}
                    >
                      Return to Store Overview
                    </button>
                  </div>
                </div>
              ) : (
                  <Page />
              )}
            </Suspense>
            </PageErrorBoundary>
          ) : null}
          </main>

        {/* Dropdown Popovers */}
        <AnimatePresence>
          {panel === 'branches' && snapshot && canSwitchBranches ? (
            <motion.div className="popover" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <div className="pop-head">
                <strong>Switch pharmacy branch</strong>
                {activeStoreId && isSuperAdmin ? (
                  <button type="button" className="btn-soft" onClick={() => { exitStore(); setPanel(null) }}>
                    All branches
                  </button>
                ) : null}
              </div>
              {snapshot.pharmacies.map((ph) => (
                <button
                  key={ph.id}
                  type="button"
                  className="notice"
                  onClick={() => {
                    openStore(ph.id)
                    setPanel(null)
                  }}
                >
                  <b>{ph.name}</b>
                  <span>{ph.address}</span>
                </button>
              ))}
            </motion.div>
          ) : null}

          {panel === 'notices' && snapshot ? (() => {
            const seen = new Set<string>()
            const dedupedNotices = snapshot.notices.filter((n) => {
              const key = `${n.kind}|${n.title}|${n.body}`
              if (seen.has(key)) return false
              seen.add(key)
              return true
            })
            const pendingOrders = snapshot.orders.filter((o) =>
              ['placed', 'preparing', 'ready_for_pickup', 'out_for_delivery'].includes(o.status),
            )
            const unassignedDelivery = pendingOrders.filter(
              (o) => o.deliveryType !== 'pickup' && !o.riderId,
            )
            const unpaidOrders = snapshot.orders.filter(
              (o) => o.status !== 'cancelled' && o.paymentStatus !== 'paid',
            )
            const pendingRx = snapshot.prescriptions.filter((p) => p.status === 'pending').length
            const threshold = snapshot.settings?.lowStockThreshold ?? 10
            const lowStock = snapshot.medicines.filter((m) => m.stock <= threshold).length
            const nearExpiry = snapshot.medicines.filter((m) => {
              if (m.stock <= 0) return false
              const st = expiryState(m.expiry)
              return st === 'expired' || st === 'soon'
            }).length

            const liveQueues: Array<{
              id: string
              cat: 'orders' | 'inventory' | 'riders'
              title: string
              body: string
              page: PageId
              subId?: string
            }> = []
            if (pendingOrders.length > 0) {
              liveQueues.push({
                id: 'q-orders',
                cat: 'orders',
                title: `${pendingOrders.length} active order(s)`,
                body: 'Orders in placed, preparing, ready, or out-for-delivery state.',
                page: 'orders',
              })
            }
            if (pendingRx > 0) {
              liveQueues.push({
                id: 'q-rx',
                cat: 'orders',
                title: `${pendingRx} pending prescription(s)`,
                body: 'Photo requests awaiting pharmacist verification.',
                page: 'prescriptions',
              })
            }
            if (unassignedDelivery.length > 0) {
              liveQueues.push({
                id: 'q-unassigned',
                cat: 'riders',
                title: `${unassignedDelivery.length} unassigned delivery order(s)`,
                body: 'Delivery orders needing rider assignment or attention.',
                page: 'riders',
                subId: 'rider-assignments',
              })
            }
            if (unpaidOrders.length > 0) {
              liveQueues.push({
                id: 'q-unpaid',
                cat: 'riders',
                title: `${unpaidOrders.length} unpaid / COD open order(s)`,
                body: 'Pending COD collection or payment settlement.',
                page: 'payments',
              })
            }
            if (lowStock > 0) {
              liveQueues.push({
                id: 'q-lowstock',
                cat: 'inventory',
                title: `${lowStock} low / out-of-stock SKU(s)`,
                body: `Stock at or below threshold (${threshold} units).`,
                page: 'medicines',
              })
            }
            if (nearExpiry > 0) {
              liveQueues.push({
                id: 'q-expiry',
                cat: 'inventory',
                title: `${nearExpiry} near-expiry / expired batch(es)`,
                body: 'Review batches expiring within 90 days.',
                page: 'expiry-reports',
              })
            }

            const visibleQueues = liveQueues.filter((q) => activityFilter === 'all' || q.cat === activityFilter)
            const visibleNotices = dedupedNotices.filter((n) => {
              if (activityFilter === 'all') return true
              if (activityFilter === 'inventory') return n.kind === 'low_stock' || n.kind === 'expiry'
              if (activityFilter === 'orders') return n.kind === 'customer_app_order' || n.page === 'orders' || n.page === 'prescriptions'
              return n.page === 'riders' || n.page === 'payments'
            })

            return (
              <motion.div className="popover" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <div className="pop-head">
                  <strong>Alerts &amp; Activity Center</strong>
                  <span>{visibleQueues.length + visibleNotices.length}</span>
                </div>
                <div className="btn-row" style={{ padding: '6px 10px', flexWrap: 'wrap', gap: 4 }}>
                  {([
                    ['all', 'All'],
                    ['orders', 'Orders & Rx'],
                    ['inventory', 'Inventory'],
                    ['riders', 'Riders & COD'],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={activityFilter === id ? 'chip is-on' : 'chip'}
                      onClick={() => setActivityFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {visibleQueues.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    className="notice"
                    onClick={() => navigateToPage(q.page, q.subId)}
                  >
                    <b>{q.title}</b>
                    <span>{q.body}</span>
                    <em>Live queue · Open module</em>
                  </button>
                ))}
                {visibleNotices.map((notice) => (
                  <button
                    key={notice.id}
                    type="button"
                    className="notice"
                    onClick={() => navigateToPage(notice.page)}
                  >
                    <b>{notice.title}</b>
                    <span>{notice.body}</span>
                    <em><Clock size={12} /> {notice.at}</em>
                  </button>
                ))}
                {visibleQueues.length === 0 && visibleNotices.length === 0 ? (
                  <div className="empty">No alerts right now.</div>
                ) : null}
              </motion.div>
            )
          })() : null}

          {panel === 'activity' && snapshot ? (
            <motion.div className="popover" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <div className="pop-head"><strong>Recent activity</strong></div>
              {snapshot.orders.slice(0, 6).map((order) => (
                <button key={order.id} type="button" className="notice" onClick={() => navigateToPage('orders')}>
                  <b>{order.id} · {order.status}</b>
                  <span>{order.customerName} — {money(order.total)}</span>
                </button>
              ))}
            </motion.div>
          ) : null}

          {panel === 'runtime' && snapshot ? (
            <motion.div className="popover small" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <div className="pop-head">
                <strong>Module Runtime</strong>
                <span>{ALL_ECOSYSTEM_MODULES.length} modules</span>
              </div>
              <button className="notice" type="button" onClick={() => { setPanel(null); openModulesView() }}>
                <b>All Modules Catalog</b>
                <span>{ALL_ECOSYSTEM_MODULES.filter((m) => m.status === 'implemented' && (!m.ownerOnly || isSuperAdmin)).length} active modules ready</span>
              </button>
              {isSuperAdmin ? (
                <button className="notice" type="button" onClick={() => { setPanel(null); navigateToPage('pharmacies', 'branches') }}>
                  <b>Pharmacy Branches ({snapshot.pharmacies.length})</b>
                  <span>{snapshot.pharmacies.filter((p) => p.status === 'active').length} active stores synced</span>
                </button>
              ) : null}
            </motion.div>
          ) : null}

          {panel === 'user' && snapshot ? (
            <motion.div className="popover small" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <div className="pop-head">
                <strong>{snapshot.admin.name}</strong>
                <span>{snapshot.admin.role} · {currencyCode}</span>
              </div>
              <button className="notice" type="button" onClick={() => navigateToPage('scanner', 'admin-panel')}>
                <b>Scanner &amp; Verification</b><span>Pending &amp; duplicate queues</span>
              </button>
              <button className="notice" type="button" onClick={() => navigateToPage('reviews')}>
                <b>Review Moderation</b><span>Product &amp; store reviews</span>
              </button>
              <button className="notice" type="button" onClick={() => navigateToPage('settings', 'settings')}>
                <b>Settings</b><span>Store &amp; currency preferences</span>
              </button>
              <button className="notice" type="button" onClick={signOut}>
                <b>Sign out</b><span>End this admin session</span>
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      {/* Find by Code / Global Search Modal */}
      <AnimatePresence>
        {panel === 'search' ? (
          <motion.div className="modal-backdrop" onMouseDown={() => setPanel(null)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="palette" onMouseDown={(event) => event.stopPropagation()} initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
              <div className="search">
                <Search size={16} />
                <input
                  autoFocus
                  placeholder="Find by code, SKU, order ID, medicine, or patient…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <div className="mt">
                {query.trim() && results.length === 0 ? <div className="empty">Nothing matches “{query}”.</div> : null}
                {results.map((result, index) => {
                  const showGroup = index === 0 || results[index - 1].group !== result.group
                  return (
                    <div key={`${result.group}-${result.id}`}>
                      {showGroup ? <div className="group-label">{result.group}</div> : null}
                      <button
                        className="result"
                        type="button"
                        onClick={() => {
                          setQuery('')
                          navigateToPage(result.page, '', result.search)
                        }}
                      >
                        <span><b>{result.title}</b><span>{result.meta}</span></span>
                      </button>
                    </div>
                  )
                })}
                {!query.trim() ? <div className="empty">Try an order number, medicine SKU/barcode, or patient name.</div> : null}
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {(panel === 'notices' || panel === 'activity' || panel === 'user' || panel === 'branches' || panel === 'runtime') ? (
        <button className="pop-backdrop" aria-label="Close menu" type="button" onClick={() => setPanel(null)} />
      ) : null}

      <div className="toast-wrap" aria-live="polite">
        <AnimatePresence>
          {toasts.map((item) => (
            <motion.div key={item.id} className="toast" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              {item.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}
