import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowLeft,
  PackageX,
  PanelLeftClose,
  PanelLeftOpen,
  Volume2,
  VolumeX,
  BarChart3,
  Boxes,
  Bell,
  Bike,
  ChevronDown,
  ClipboardList,
  Clock,
  FileText,
  HeartPulse,
  LayoutGrid,
  LogOut,
  MapPin,
  MessageSquare,
  Split,
  Moon,
  Pill,
  RefreshCw,
  Search,
  Settings,
  CreditCard,
  ShoppingBag,
  Smartphone,
  Sun,
  Truck,
  UserCog,
  Users,
} from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import { STORE_TOP_NAV, TOP_NAV } from '../nav'
import type { PageId } from '../types'
import { useLiveAlerts } from '../lib/liveAlerts'
import { AuditPage } from '../pages/Audit'
import { CustomersPage } from '../pages/Customers'
import { MedicinesPage } from '../pages/Medicines'
import { PurchasingPage } from '../pages/Purchasing'
import { MessagesPage } from '../pages/Messages'
import { MobileAppPage } from '../pages/MobileApp'
import { OrdersPage } from '../pages/Orders'
import { OverviewPage } from '../pages/Overview'
import { OperationsPage } from '../pages/Operations'
import { PayoutsPage } from '../pages/Payouts'
import { LoyaltyPage } from '../pages/Loyalty'
import { ParallelPage } from '../pages/Parallel'
import { PaymentsPage } from '../pages/Payments'
import { PharmaciesPage } from '../pages/Pharmacies'
import { PrescriptionsPage } from '../pages/Prescriptions'
import { RemindersPage } from '../pages/Reminders'
import { ReportsPage } from '../pages/Reports'
import { RidersPage } from '../pages/Riders'
import { SettingsPage } from '../pages/Settings'
import { TeamAccessPage } from '../pages/TeamAccess'

const PAGES: Record<PageId, () => ReactNode> = {
  overview: OverviewPage,
  operations: OperationsPage,
  payouts: PayoutsPage,
  loyalty: LoyaltyPage,
  orders: OrdersPage,
  payments: PaymentsPage,
  medicines: MedicinesPage,
  purchasing: PurchasingPage,
  prescriptions: PrescriptionsPage,
  customers: CustomersPage,
  pharmacies: PharmaciesPage,
  riders: RidersPage,
  team: TeamAccessPage,
  parallel: ParallelPage,
  reminders: RemindersPage,
  mobile: MobileAppPage,
  reports: ReportsPage,
  audit: AuditPage,
  messages: MessagesPage,
  settings: SettingsPage,
}

const RAIL: { id: PageId; label: string; icon: typeof LayoutGrid }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'operations', label: 'Operations', icon: ClipboardList },
  { id: 'payouts', label: 'Rider Payouts', icon: CreditCard },
  { id: 'loyalty', label: 'Promotions', icon: HeartPulse },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'medicines', label: 'Medicines', icon: Pill },
  { id: 'purchasing', label: 'Purchasing', icon: Boxes },
  { id: 'prescriptions', label: 'Photo Requests', icon: FileText },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'pharmacies', label: 'Stores', icon: MapPin },
  { id: 'riders', label: 'Rider Management', icon: Bike },
  { id: 'parallel', label: 'Parallel', icon: Split },
  { id: 'reminders', label: 'Reminders', icon: HeartPulse },
  { id: 'mobile', label: 'Mobile App', icon: Smartphone },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'audit', label: 'Audit', icon: ClipboardList },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'settings', label: 'Settings', icon: Settings },
]

const STORE_RAIL: { id: PageId; label: string; icon: typeof LayoutGrid }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'operations', label: 'Operations', icon: ClipboardList },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'medicines', label: 'Products', icon: Pill },
  { id: 'purchasing', label: 'Purchasing', icon: Boxes },
  { id: 'prescriptions', label: 'Photo Requests', icon: FileText },
  { id: 'pharmacies', label: 'Delivery', icon: Truck },
  { id: 'riders', label: 'Rider Management', icon: Bike },
  { id: 'team', label: 'Team & Access', icon: UserCog },
  { id: 'settings', label: 'Store', icon: Settings },
]

const RAIL_KEY = 'hera-admin-rail'

type Panel = 'notices' | 'activity' | 'user' | 'search' | null

export function Shell() {
  const dash = useDashboard()
  const [panel, setPanel] = useState<Panel>(null)
  const [query, setQuery] = useState('')
  const [email, setEmail] = useState('ava@hera.care')
  const [password, setPassword] = useState('HeraAdmin!234')
  const [signingIn, setSigningIn] = useState(false)
  const [railOpen, setRailOpen] = useState(() => {
    try {
      return window.localStorage.getItem(RAIL_KEY) !== 'collapsed'
    } catch {
      return true
    }
  })
  const toggleRail = () =>
    setRailOpen((current) => {
      try {
        window.localStorage.setItem(RAIL_KEY, current ? 'collapsed' : 'open')
      } catch {
        /* ignore */
      }
      return !current
    })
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
    exitStore,
    notify,
  } = dash
  const live = useLiveAlerts(snapshot, notify)
  const inStore = Boolean(activeStoreId && activeStore)
  const topNav = inStore ? STORE_TOP_NAV : TOP_NAV
  const isOwner = snapshot?.admin.roleKey === 'ADMIN'
  const rail = inStore ? STORE_RAIL : RAIL.filter((item) => item.id !== 'audit' || isOwner)

  useEffect(() => {
    setPanel(null)
  }, [page])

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
    snapshot.pharmacies.forEach((pharmacy) => {
      if (pharmacy.name.toLowerCase().includes(q)) {
        items.push({ id: pharmacy.id, group: 'Stores', title: pharmacy.name, meta: pharmacy.address, page: 'pharmacies' })
      }
    })
    return items.slice(0, 12)
  }, [query, snapshot])

  const pageResults = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return (inStore ? STORE_RAIL : RAIL)
      .filter((item) => item.label.toLowerCase().includes(q))
      .slice(0, 5)
  }, [query, inStore])

  if (!signedIn) {
    return (
      <div className="signed">
        <div className="signed-glow" aria-hidden="true" />
        <div className="signed-grid" aria-hidden="true" />
        <div className="signed-shell">
          <aside className="signed-hero">
            <div className="signed-hero-mark">h</div>
            <p className="signed-kicker">Pharmacy operations</p>
            <h1 className="signed-brand">hera.</h1>
            <p className="signed-lead">Manage medicines, stock, charges, and every store order from one calm desk.</p>
            <ul className="signed-points">
              <li>Live catalog sync to the app</li>
              <li>Store-level delivery & service charges</li>
              <li>Order status and patient detail</li>
            </ul>
          </aside>
          <form
            className="signed-card"
            onSubmit={(event) => {
              event.preventDefault()
              setSigningIn(true)
              void signIn(email, password).finally(() => setSigningIn(false))
            }}
          >
            <p className="signed-card-kicker">Admin access</p>
            <h2>Sign in</h2>
            <p className="signed-card-sub">Pharmacy leads and store staff use their Hera account.</p>
            <label className="field signed-field">
              <span>Email</span>
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" placeholder="you@hera.care" />
            </label>
            <label className="field signed-field">
              <span>Password</span>
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" placeholder="••••••••" />
            </label>
            <button className="signed-submit" type="submit" disabled={signingIn}>
              {signingIn ? 'Signing in…' : 'Continue to admin'}
            </button>
            <p className="signed-hint">Demo · ava@hera.care · store staff · leo@hera.care</p>
          </form>
        </div>
      </div>
    )
  }

  const unread = live.badge
  const mail = snapshot?.threads.some((thread) => thread.unread > 0) ?? false
  const Page = PAGES[page]

  return (
    <div className="canvas">
      <div className="shell">
        <header className="topbar">
          <button className="brand" type="button" onClick={() => (inStore ? go('overview') : go('overview'))}>
            <span className="brand-mark">h</span>
            <span className="brand-copy">
              <b>hera</b>
              <small>
                {inStore
                  ? `${activeStore!.name}${activeStore!.code ? ` (${activeStore!.code})` : ''}`
                  : 'Pharmacy admin'}
              </small>
            </span>
          </button>
          {inStore ? (
            <button className="store-exit" type="button" onClick={exitStore}>
              <ArrowLeft size={14} />
              All stores
            </button>
          ) : null}
          <nav className="nav-pill" aria-label="Primary">
            {topNav.map((item) => {
              const active = page === item.id
              return (
                <button key={item.id} className={active ? 'nav-item is-active' : 'nav-item'} type="button" onClick={() => go(item.id)} aria-current={active ? 'page' : undefined}>
                  {active ? <motion.span layoutId="top-pill" className="nav-item-bg" transition={{ type: 'spring', stiffness: 420, damping: 34 }} /> : null}
                  <span className="nav-item-label">{item.label}</span>
                </button>
              )
            })}
          </nav>
          <div className="tool-group">
            <button
              className="icon-btn"
              type="button"
              aria-label="Refresh orders and data"
              title="Refresh data"
              onClick={() => void reload()}
            >
              <RefreshCw size={16} />
            </button>
            <button className="icon-btn" type="button" aria-label="Search" onClick={() => setPanel('search')}><Search size={16} /></button>
            <button className="icon-btn" type="button" aria-label="Notifications" onClick={() => setPanel(panel === 'notices' ? null : 'notices')}>
              <Bell size={16} />
              {unread > 0 ? <i className="ping" /> : null}
            </button>
            <button className="icon-btn" type="button" aria-label="Recent activity" onClick={() => setPanel(panel === 'activity' ? null : 'activity')}><Clock size={16} /></button>
          </div>
          <button className="user-chip" type="button" onClick={() => setPanel(panel === 'user' ? null : 'user')}>
            <span className="avatar">{snapshot?.admin.initials ?? 'AP'}</span>
            <span>
              <b>{snapshot?.admin.name ?? 'Ava Patel'}</b>
              <small>
                {inStore
                  ? `${activeStore!.name}${activeStore!.code ? ` · ${activeStore!.code}` : ''}`
                  : (snapshot?.admin.email ?? 'ava@hera.care')}
              </small>
            </span>
            <ChevronDown size={16} />
          </button>
        </header>

        <div className="workspace">
          <aside className={railOpen ? 'rail-col is-open' : 'rail-col'}>
            <div className="theme-pill" aria-label="Theme">
              <button className={theme === 'light' ? 'is-on' : ''} type="button" aria-label="Light theme" onClick={() => setTheme('light')}><Sun size={16} /></button>
              <button className={theme === 'dark' ? 'is-on' : ''} type="button" aria-label="Dark theme" onClick={() => setTheme('dark')}><Moon size={16} /></button>
            </div>
            <button className="rail-toggle" type="button" onClick={toggleRail} aria-label={railOpen ? 'Collapse sidebar' : 'Expand sidebar'} title={railOpen ? 'Collapse sidebar' : 'Expand sidebar'}>
              {railOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
              <span className="rail-label">Collapse</span>
            </button>
            <div className="rail" aria-label="Sections">
              {rail.map((item) => {
                const Icon = item.icon
                const active = page === item.id
                return (
                  <button
                    key={item.id}
                    className={active ? 'rail-btn is-on' : 'rail-btn'}
                    type="button"
                    onClick={() => go(item.id)}
                    aria-label={item.label}
                    title={item.label}
                    aria-current={active ? 'page' : undefined}
                  >
                    <span className="rail-btn-circle" aria-hidden="true" />
                    <Icon size={20} strokeWidth={1.85} />
                    <span className="rail-label">{item.label}</span>
                    {item.id === 'messages' && mail ? <i className="ping" /> : null}
                    {item.id === 'medicines' && live.alerts.length > 0 ? <span className="rail-count" aria-label={`${live.alerts.length} stock alerts`}>{live.alerts.length}</span> : null}
                    <span className="rail-tip">{item.label}</span>
                  </button>
                )
              })}
            </div>
            <div className="logout-pill grow">
              {inStore ? (
                <button className="rail-btn" type="button" aria-label="All stores" title="All stores" onClick={exitStore}>
                  <span className="rail-btn-circle" aria-hidden="true" />
                  <MapPin size={20} strokeWidth={1.85} />
                  <span className="rail-label">All stores</span>
                  <span className="rail-tip">All stores</span>
                </button>
              ) : null}
              <button className="rail-btn" type="button" aria-label="Sign out" title="Sign out" onClick={signOut}>
                <span className="rail-btn-circle" aria-hidden="true" />
                <LogOut size={20} strokeWidth={1.85} />
                <span className="rail-label">Sign out</span>
                <span className="rail-tip">Sign out</span>
              </button>
            </div>
          </aside>

          <main className="content">
            {error ? (
              <div className="error-banner">
                {error}
                <button className="btn-soft" type="button" onClick={() => void reload()} style={{ marginLeft: 8 }}>Retry</button>
              </div>
            ) : null}
            {loading || !snapshot ? (
              <div className="grid-3">
                <div className="skel" />
                <div className="skel" />
                <div className="skel" />
              </div>
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${activeStoreId ?? 'all'}-${page}`}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                >
                  <Page />
                </motion.div>
              </AnimatePresence>
            )}
          </main>
        </div>

        <AnimatePresence>
          {panel === 'notices' && snapshot ? (
            <motion.div className="popover" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }}>
              <div className="pop-head">
                <strong>Notifications</strong>
                <span className="pop-actions">
                  <button className="btn-ghost" type="button" onClick={live.toggleSound} aria-label={live.soundOn ? 'Mute alert sound' : 'Turn alert sound on'} title={live.soundOn ? 'Sound on' : 'Sound off'}>
                    {live.soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
                  </button>
                  <button className="btn-ghost" type="button" onClick={() => void markNoticesRead()}>Mark read</button>
                </span>
              </div>
              {live.alerts.length > 0 ? (
                <>
                  <div className="group-label">Stock alerts · {live.alerts.length}</div>
                  {live.alerts.slice(0, 8).map((alert) => (
                    <button key={alert.id} className={`notice stock-${alert.level}`} type="button" onClick={() => go('medicines')}>
                      <b>{alert.level === 'out' ? <PackageX size={13} /> : <AlertTriangle size={13} />} {alert.title}</b>
                      <span>{alert.detail}</span>
                    </button>
                  ))}
                  {live.alerts.length > 8 ? <div className="empty">+{live.alerts.length - 8} more in Medicines</div> : null}
                  <div className="group-label">Updates</div>
                </>
              ) : null}
              {snapshot.notices.map((notice) => (
                <button key={notice.id} className={notice.read ? 'notice' : 'notice unread'} type="button" onClick={() => go(notice.page)}>
                  <b>{notice.title}</b>
                  <span>{notice.body}</span>
                </button>
              ))}
            </motion.div>
          ) : null}
          {panel === 'activity' && snapshot ? (
            <motion.div className="popover" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <div className="pop-head"><strong>Recent orders</strong></div>
              {snapshot.orders
                .filter((order) => !activeStoreId || order.pharmacyId === activeStoreId)
                .slice(0, 5)
                .map((order) => (
                <button key={order.id} className="notice" type="button" onClick={() => go('orders')}>
                  <b>{order.id} · ${order.total.toFixed(2)}</b>
                  <span>{order.customerName} · {order.itemSummary}</span>
                </button>
              ))}
            </motion.div>
          ) : null}
          {panel === 'user' ? (
            <motion.div className="popover" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={{ width: 240 }}>
              <button className="notice" type="button" onClick={() => go('settings')}><b>Settings</b><span>Store preferences</span></button>
              <button className="notice" type="button" onClick={signOut}><b>Sign out</b><span>End this demo session</span></button>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {panel === 'search' ? (
          <motion.div className="modal-backdrop" onMouseDown={() => setPanel(null)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="palette" onMouseDown={(event) => event.stopPropagation()} initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
              <div className="search">
                <Search size={16} />
                <input autoFocus placeholder="Search orders, medicines, patients…" value={query} onChange={(event) => setQuery(event.target.value)} />
              </div>
              <div className="mt">
                {query.trim() && results.length === 0 && pageResults.length === 0 ? <div className="empty">Nothing matches “{query}”.</div> : null}
                {pageResults.length > 0 ? <div className="group-label">Go to page</div> : null}
                {pageResults.map((item) => (
                  <button key={`page-${item.id}`} className="result" type="button" onClick={() => { setQuery(''); go(item.id) }}>
                    <span><b>{item.label}</b><span>Open page</span></span>
                  </button>
                ))}
                {results.map((result, index) => {
                  const showGroup = index === 0 || results[index - 1].group !== result.group
                  return (
                    <div key={`${result.group}-${result.id}`}>
                      {showGroup ? <div className="group-label">{result.group}</div> : null}
                      <button className="result" type="button" onClick={() => { setQuery(''); go(result.page, result.search) }}>
                        <span><b>{result.title}</b><span>{result.meta}</span></span>
                      </button>
                    </div>
                  )
                })}
                {!query.trim() ? <div className="empty">Try a patient, SKU, order id or page name. Press Esc to close.</div> : null}
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {(panel === 'notices' || panel === 'activity' || panel === 'user') ? (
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