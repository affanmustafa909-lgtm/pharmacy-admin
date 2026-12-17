import { useEffect, useMemo, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, RefreshCw, ScanLine, ShoppingBag, Star, Wallet } from 'lucide-react'
import { CountUp } from '../components/CountUp'
import { Modal } from '../components/Modal'
import { OrderDetail } from '../components/OrderDetail'
import { OrderTable } from '../components/OrderTable'
import { SalesChart } from '../components/SalesChart'
import { useDashboard } from '../context/DashboardContext'
import { deltaText, money, orderLabel } from '../lib/format'
import { EXPIRY_SOON_DAYS, calendarDaysLeft, expiryLabel, expiryState, formatExpiry } from '../lib/expiry-Status'
import type { MonthPoint, OrderStatus } from '../types'

type DateRangeKey = '7D' | '30D' | '90D' | 'YTD'

function rangeStartDate(range: DateRangeKey): Date {
  const now = new Date()
  if (range === 'YTD') {
    return new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0)
  }
  const days = range === '7D' ? 7 : range === '30D' ? 30 : 90
  const start = new Date(now)
  start.setDate(start.getDate() - (days - 1))
  start.setHours(0, 0, 0, 0)
  return start
}

function buildDailySeries(orders: Array<{ createdAt: string; total: number; status: OrderStatus }>): MonthPoint[] {
  const byDay = new Map<string, { label: string; sales: number; returns: number }>()
  for (const order of orders) {
    const d = new Date(order.createdAt)
    if (Number.isNaN(d.getTime())) continue
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const label = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
    const entry = byDay.get(key) ?? { label, sales: 0, returns: 0 }
    if (order.status === 'cancelled') {
      entry.returns += order.total
    } else {
      entry.sales += order.total
    }
    byDay.set(key, entry)
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, v]) => ({ month: v.label, sales: Number(v.sales.toFixed(2)), returns: Number(v.returns.toFixed(2)) }))
}

function statusColor(status: string): string {
  switch (status) {
    case 'delivered':
    case 'collected':
      return '#159a4a'
    case 'placed':
      return '#2563eb'
    case 'preparing':
      return '#d97706'
    case 'ready_for_pickup':
      return '#0f766e'
    case 'out_for_delivery':
      return '#7c3aed'
    case 'cancelled':
      return '#e11d48'
    default:
      return '#64748b'
  }
}

function KpiSparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null
  const max = Math.max(...points, 1)
  const min = Math.min(...points, 0)
  const span = Math.max(1, max - min)
  const w = 120
  const h = 28
  const coords = points.map((v, i) => {
    const x = (i / Math.max(1, points.length - 1)) * w
    const y = h - 3 - ((v - min) / span) * (h - 6)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  return (
    <svg className="kpi-spark" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline
        fill="none"
        stroke="var(--teal)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords.join(' ')}
      />
    </svg>
  )
}

function Delta({ value, note }: { value: number | null | undefined; note: string }) {
  if (value === null) {
    return (
      <div className="delta" style={{ color: '#0f766e' }}>
        New <em>{note}</em>
      </div>
    )
  }
  if (value === undefined || !Number.isFinite(value)) {
    return (
      <div className="delta" style={{ color: 'var(--muted)' }}>
        N/A
      </div>
    )
  }
  if (value === 0) {
    return (
      <div className="delta" style={{ color: 'var(--muted)' }}>
        0.0% <em>no change</em>
      </div>
    )
  }
  const up = value > 0
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <div className={up ? 'delta good' : 'delta bad'}>
      <Icon size={13} />
      {deltaText(value)} <em>{note}</em>
    </div>
  )
}

export function OverviewPage() {
  const { snapshot, loading, error, reload, recordPayout, restock, activeStoreId, activeStore, isStorePortal, openStore, go } = useDashboard()
  const data = snapshot!
  const customerAppNotices = useMemo(() => {
    const seen = new Set<string>()
    return data.notices.filter((notice) => {
      if (notice.read) return false
      const matches =
        notice.kind === 'customer_app_order' ||
        /customer app/i.test(notice.title) ||
        /customer app/i.test(notice.body)
      if (!matches) return false
      const key = `${notice.title}|${notice.body}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [data.notices])

  const inventoryNotices = useMemo(() => {
    const seen = new Set<string>()
    return data.notices.filter((notice) => {
      if (notice.read || (notice.kind !== 'low_stock' && notice.kind !== 'expiry')) return false
      const key = `${notice.kind}|${notice.title}|${notice.body}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [data.notices])

  const [store, setStore] = useState(activeStoreId ?? 'all')
  const [dateRange, setDateRange] = useState<DateRangeKey>('30D')
  const [hoveredStatus, setHoveredStatus] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<OrderStatus | 'all'>('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const [payoutOpen, setPayoutOpen] = useState(false)
  const [restockOpen, setRestockOpen] = useState(false)
  const [amount, setAmount] = useState('2400')
  const [note, setNote] = useState('Friday settlement')
  const scopedMeds = data.medicines.filter((item) => !activeStoreId || item.storeId === activeStoreId)
  const [medicineId, setMedicineId] = useState(scopedMeds[0]?.id ?? '')
  const [quantity, setQuantity] = useState('24')

  const expiryAlerts = scopedMeds
    .filter((item) => item.stock > 0)
    .map((item) => ({
      id: item.id,
      name: item.name,
      batch: item.batch,
      stock: item.stock,
      expiry: item.expiry,
      state: expiryState(item.expiry),
      days: calendarDaysLeft(item.expiry),
    }))
    .filter((row) => row.state === 'expired' || row.state === 'soon')
    .sort((a, b) => (a.days ?? 0) - (b.days ?? 0))
  const expiredCount = expiryAlerts.filter((row) => row.state === 'expired').length
  const soonCount = expiryAlerts.filter((row) => row.state === 'soon').length

  useEffect(() => {
    setStore(activeStoreId ?? 'all')
  }, [activeStoreId])

  useEffect(() => {
    if (!scopedMeds.some((item) => item.id === medicineId)) {
      setMedicineId(scopedMeds[0]?.id ?? '')
    }
  }, [scopedMeds, medicineId])

  const metrics = data.metrics[store] ?? data.metrics.all
  const chart = data.chart[store] ?? data.chart.all

  const scopedOrders = useMemo(
    () => data.orders.filter((order) => store === 'all' || order.pharmacyId === store),
    [data.orders, store],
  )

  const rangeFilteredOrders = useMemo(() => {
    const startMs = rangeStartDate(dateRange).getTime()
    return scopedOrders.filter((order) => {
      const t = new Date(order.createdAt).getTime()
      return Number.isFinite(t) && t >= startMs
    })
  }, [dateRange, scopedOrders])

  const activeChartSeries = useMemo(() => {
    if (dateRange === '7D' || dateRange === '30D') {
      return buildDailySeries(rangeFilteredOrders)
    }
    if (dateRange === '90D') {
      return chart.slice(-3)
    }
    return chart
  }, [chart, dateRange, rangeFilteredOrders])

  const channelBreakdown = useMemo(() => {
    const nonCancelled = rangeFilteredOrders.filter((o) => o.status !== 'cancelled')
    const totalCount = nonCancelled.length
    const appOrders = nonCancelled.filter((o) => /mobile|app|online/i.test(o.channel || ''))
    const posOrders = nonCancelled.filter((o) => /pos|speedy|counter/i.test(o.channel || ''))
    const rxOrders = nonCancelled.filter((o) => Boolean(o.prescriptionNumber && o.prescriptionNumber.trim()))

    const rows: Array<{
      id: string
      label: string
      count: number
      revenue: number
      target: 'orders' | 'pos' | 'prescriptions'
    }> = [
      {
        id: 'app',
        label: 'Customer App',
        count: appOrders.length,
        revenue: appOrders.reduce((sum, o) => sum + o.total, 0),
        target: 'orders' as const,
      },
      {
        id: 'pos',
        label: 'POS / Counter',
        count: posOrders.length,
        revenue: posOrders.reduce((sum, o) => sum + o.total, 0),
        target: 'pos' as const,
      },
    ]
    if (rxOrders.length > 0) {
      rows.push({
        id: 'rx',
        label: 'Prescription Orders',
        count: rxOrders.length,
        revenue: rxOrders.reduce((sum, o) => sum + o.total, 0),
        target: 'prescriptions' as const,
      })
    }
    return { totalCount, rows }
  }, [rangeFilteredOrders])

  const orders = useMemo(() => {
    return rangeFilteredOrders.filter((order) => {
      const statusOk = status === 'all' || order.status === status
      const text = `${order.id} ${order.customerName} ${order.itemSummary}`.toLowerCase()
      return statusOk && text.includes(query.trim().toLowerCase())
    })
  }, [rangeFilteredOrders, query, status])

  const pendingOrdersCount = rangeFilteredOrders.filter((o) =>
    ['placed', 'preparing', 'ready_for_pickup', 'out_for_delivery'].includes(o.status),
  ).length
  const completedOrdersCount = rangeFilteredOrders.filter((o) =>
    ['delivered', 'collected'].includes(o.status),
  ).length
  const activeStoresCount = data.pharmacies.filter((p) => p.status === 'active').length
  const pendingRxCount =
    data.dashboardCounts?.pendingRx ??
    data.prescriptions.filter((p) => p.status === 'pending').length
  const lowStockThreshold = data.settings?.lowStockThreshold ?? 10
  const lowStockCount =
    data.dashboardCounts?.lowStock ??
    scopedMeds.filter((m) => m.stock <= lowStockThreshold).length

  const orderStatusBreakdown = useMemo(() => {
    const counts: Record<string, number> = {}
    rangeFilteredOrders.forEach((o) => {
      counts[o.status] = (counts[o.status] ?? 0) + 1
    })
    return Object.entries(counts).sort((a, b) => b[1] - a[1])
  }, [rangeFilteredOrders])

  const branchAnalytics = useMemo(() => {
    const startMs = rangeStartDate(dateRange).getTime()
    const rows = data.locations
      .filter((loc) => !activeStoreId || loc.pharmacyId === activeStoreId)
      .map((loc) => {
        const branchOrders = data.orders.filter((o) => {
          if (o.pharmacyId !== loc.pharmacyId) return false
          const t = new Date(o.createdAt).getTime()
          return Number.isFinite(t) && t >= startMs
        })
        const branchRevenue = branchOrders
          .filter((o) => o.status !== 'cancelled')
          .reduce((sum, o) => sum + o.total, 0)
        const pendingCount = branchOrders.filter((o) =>
          ['placed', 'preparing', 'ready_for_pickup', 'out_for_delivery'].includes(o.status),
        ).length
        const branchLowStock = data.medicines.filter(
          (m) => m.storeId === loc.pharmacyId && m.stock <= lowStockThreshold,
        ).length
        return {
          ...loc,
          rangeOrders: branchOrders.length,
          rangeRevenue: branchRevenue,
          pendingCount,
          lowStockCount: branchLowStock,
        }
      })
    const maxRevenue = Math.max(...rows.map((r) => Math.max(r.rangeRevenue, r.revenue)), 1)
    return { rows, maxRevenue }
  }, [activeStoreId, data.locations, data.medicines, data.orders, dateRange, lowStockThreshold])

  const inventoryHealth = useMemo(() => {
    const medsForStore = scopedMeds.filter((m) => store === 'all' || m.storeId === store)
    let outOfStock = 0
    let expired = 0
    let expiringSoon = 0
    let lowStock = 0
    let healthy = 0
    for (const m of medsForStore) {
      if (m.stock <= 0) {
        outOfStock += 1
        continue
      }
      const exp = expiryState(m.expiry)
      if (exp === 'expired') {
        expired += 1
      } else if (exp === 'soon') {
        expiringSoon += 1
      } else if (m.stock <= lowStockThreshold) {
        lowStock += 1
      } else {
        healthy += 1
      }
    }
    const total = medsForStore.length
    return {
      total,
      segments: [
        { key: 'healthy', label: 'In Stock', count: healthy, color: '#159a4a' },
        { key: 'low', label: 'Low Stock', count: lowStock, color: '#d97706' },
        { key: 'out', label: 'Out of Stock', count: outOfStock, color: '#e11d48' },
        { key: 'soon', label: `Expiring ≤ ${EXPIRY_SOON_DAYS}d`, count: expiringSoon, color: '#f59e0b' },
        { key: 'expired', label: 'Expired', count: expired, color: '#991b1b' },
      ],
    }
  }, [lowStockThreshold, scopedMeds, store])

  const fastMovingProducts = useMemo(() => {
    const agg = new Map<string, { name: string; qty: number; revenue: number }>()
    for (const o of rangeFilteredOrders) {
      if (o.status === 'cancelled' || !o.items?.length) continue
      for (const item of o.items) {
        const key = item.name.trim()
        if (!key) continue
        const cur = agg.get(key) ?? { name: key, qty: 0, revenue: 0 }
        cur.qty += item.quantity
        cur.revenue += item.lineTotal
        agg.set(key, cur)
      }
    }
    const sorted = [...agg.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue).slice(0, 5)
    const maxQty = Math.max(...sorted.map((s) => s.qty), 1)
    return { items: sorted, maxQty }
  }, [rangeFilteredOrders])

  const progress = Math.min(100, Math.round((metrics.dispensed / Math.max(1, metrics.capacity)) * 100))
  const openOrder = data.orders.find((order) => order.id === openId) ?? null

  return (
    <div className="erp-stack">
      <div className="erp-page-head">
        <div>
          <h1 className="erp-h1">
            {isStorePortal && activeStore
              ? `${activeStore.name} Operations`
              : activeStore
                ? `${activeStore.name} Overview`
                : 'Executive Dashboard'}
          </h1>
          <p className="erp-sub">
            {isStorePortal && activeStore
              ? `${activeStore.code} · Single-branch pharmacy operations, stock, prescriptions & shift summary.`
              : activeStore
                ? `Real-time retail, inventory, prescription, and fulfillment metrics for ${activeStore.name}.`
                : `Real-time retail, inventory, scanner verification, and branch performance across Hera Pharmacy.`}
          </p>
        </div>

        <div className="erp-topbar-right">
          <div className="overview-range-bar" role="group" aria-label="Dashboard date range">
            {(['7D', '30D', '90D', 'YTD'] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={dateRange === r ? 'chip is-on' : 'chip'}
                onClick={() => setDateRange(r)}
              >
                {r}
              </button>
            ))}
          </div>
          {!activeStoreId ? (
            <select
              className="select"
              value={store}
              onChange={(event) => setStore(event.target.value)}
              aria-label="Filter dashboard by store"
            >
              <option value="all">All branches</option>
              {data.pharmacies.map((pharmacy) => (
                <option key={pharmacy.id} value={pharmacy.id}>
                  {pharmacy.name.replace('Hera ', '')}
                </option>
              ))}
            </select>
          ) : null}
          <button type="button" className="erp-pill-btn erp-pill-green" onClick={() => go('pos')}>
            POS
          </button>
          {data.admin.roleKey === 'ADMIN' ? (
            <button type="button" className="erp-pill-btn" onClick={() => go('pharmacies')}>
              Pharmacies
            </button>
          ) : null}
          <button type="button" className="erp-pill-btn" onClick={() => go('orders')}>
            <ShoppingBag size={13} /> Orders
          </button>
          <button type="button" className="erp-pill-btn" onClick={() => go('scanner')}>
            <ScanLine size={13} /> Scanner
          </button>
          <button type="button" className="erp-pill-btn" onClick={() => go('reviews')}>
            <Star size={13} /> Reviews
          </button>
        </div>
      </div>

      {error ? (
        <div className="card" role="alert" style={{ borderLeft: '4px solid #dc2626', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <strong>Dashboard refresh failed</strong>
            <p className="sub">{error}</p>
          </div>
          <button type="button" className="btn-soft" onClick={() => void reload()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Retry'}
          </button>
        </div>
      ) : null}

      {isStorePortal && activeStore ? (
        <section className="card erp-store-banner">
          <div className="erp-store-banner-info">
            <span className="erp-store-banner-code">{activeStore.code}</span>
            <div>
              <strong>{activeStore.name}</strong>
              <p className="sub">{activeStore.address}</p>
            </div>
          </div>
          <div className="btn-row">
            <span className={`tag ${activeStore.status === 'active' ? 'on' : 'off'}`}>
              {activeStore.status === 'active' ? 'Branch Active' : activeStore.status}
            </span>
            <button type="button" className="btn-soft" onClick={() => go('shifts')}>
              Shifts &amp; Closing
            </button>
            <button type="button" className="btn-soft" onClick={() => go('prescriptions')}>
              Prescriptions
            </button>
            <button type="button" className="btn-soft" onClick={() => go('medicines')}>
              Medicines
            </button>
          </div>
        </section>
      ) : null}

      {/* SALES & REVENUE */}
      <section>
        <div className="erp-section-label">Sales &amp; Revenue</div>
        <div className="erp-kpi-grid">
          <div className="erp-kpi-card highlight">
            <span className="erp-kpi-label">Net Sales</span>
            <div className="erp-kpi-val"><CountUp value={metrics.netSales} money decimals={2} /></div>
            <KpiSparkline points={activeChartSeries.map((pt) => pt.sales)} />
            <Delta value={metrics.salesDelta} note="vs last month" />
          </div>
          <div className="erp-kpi-card highlight">
            <span className="erp-kpi-label">Today&apos;s Sales</span>
            <div className="erp-kpi-val"><CountUp value={metrics.ordersToday} money decimals={2} /></div>
            <Delta value={metrics.ordersDelta} note="orders vs last month" />
          </div>
          <div className="erp-kpi-card">
            <span className="erp-kpi-label">Retail Sales</span>
            <div className="erp-kpi-val"><CountUp value={metrics.retailRevenue} money decimals={2} /></div>
            <Delta value={metrics.retailDelta} note="vs last month" />
          </div>
          <div className="erp-kpi-card">
            <span className="erp-kpi-label">Prescription Sales</span>
            <div className="erp-kpi-val"><CountUp value={metrics.rxRevenue} money decimals={2} /></div>
            <Delta value={metrics.rxDelta} note="vs last month" />
          </div>
          <div className="erp-kpi-card">
            <span className="erp-kpi-label">Refunds</span>
            <div className="erp-kpi-val"><CountUp value={metrics.refunds} money decimals={2} /></div>
            <Delta value={metrics.refundsDelta} note="vs last month" />
          </div>
          <div className="erp-kpi-card">
            <span className="erp-kpi-label">Orders Today</span>
            <div className="erp-kpi-val">{data.dashboardCounts?.ordersToday ?? 0}</div>
            <span className="erp-kpi-hint">Pending Rx: {data.dashboardCounts?.pendingRx ?? 0}</span>
          </div>
        </div>
      </section>

      {/* OPERATIONS & INVENTORY */}
      <section>
        <div className="erp-section-label">Operations &amp; Inventory</div>
        <div className="erp-kpi-grid">
          <button type="button" className="erp-kpi-card" onClick={() => go('orders')} style={{ cursor: 'pointer' }}>
            <span className="erp-kpi-label">Total Orders ({dateRange})</span>
            <div className="erp-kpi-val">{rangeFilteredOrders.length}</div>
            <div className="kpi-meter" aria-hidden="true">
              <span
                style={{
                  width: `${Math.round((completedOrdersCount / Math.max(1, rangeFilteredOrders.length)) * 100)}%`,
                  background: '#159a4a',
                }}
              />
            </div>
            <span className="erp-kpi-hint">{pendingOrdersCount} active · {completedOrdersCount} completed</span>
          </button>
          <button type="button" className="erp-kpi-card" onClick={() => go('customers')} style={{ cursor: 'pointer' }}>
            <span className="erp-kpi-label">Registered Customers</span>
            <div className="erp-kpi-val">{data.customers.length}</div>
            <span className="erp-kpi-hint">Verified app accounts</span>
          </button>
          {!isStorePortal ? (
            <button
              type="button"
              className="erp-kpi-card"
              onClick={data.admin.roleKey === 'ADMIN' ? () => go('pharmacies') : undefined}
              style={{ cursor: data.admin.roleKey === 'ADMIN' ? 'pointer' : 'default' }}
            >
              <span className="erp-kpi-label">Active Stores</span>
              <div className="erp-kpi-val">{activeStoresCount}</div>
              <span className="erp-kpi-hint">{data.pharmacies.length} total branches</span>
            </button>
          ) : null}
          <button type="button" className="erp-kpi-card" onClick={() => go('prescriptions')} style={{ cursor: 'pointer' }}>
            <span className="erp-kpi-label">Pending Prescriptions</span>
            <div className="erp-kpi-val">{pendingRxCount}</div>
            <span className="erp-kpi-hint">{data.prescriptions.length} total photo requests</span>
          </button>
          <button type="button" className="erp-kpi-card" onClick={() => go('medicines')} style={{ cursor: 'pointer' }}>
            <span className="erp-kpi-label">Low Stock Alerts</span>
            <div className="erp-kpi-val">{lowStockCount}</div>
            <div className="kpi-meter" aria-hidden="true">
              <span
                style={{
                  width: `${Math.min(100, Math.round((lowStockCount / Math.max(1, scopedMeds.length)) * 100))}%`,
                  background: lowStockCount > 0 ? '#d97706' : '#159a4a',
                }}
              />
            </div>
            <span className="erp-kpi-hint">{scopedMeds.length} SKUs in scope</span>
          </button>
          <button type="button" className="erp-kpi-card" onClick={() => go('medicines')} style={{ cursor: 'pointer' }}>
            <span className="erp-kpi-label">Expiry Alerts</span>
            <div className="erp-kpi-val">{expiredCount + soonCount}</div>
            <span className="erp-kpi-hint">{expiredCount} expired · {soonCount} ≤ {EXPIRY_SOON_DAYS}d</span>
          </button>
        </div>
      </section>

      {/* OPERATIONAL ALERTS */}
      {customerAppNotices.length || inventoryNotices.length ? (
        <section className="grid-2">
          {customerAppNotices.length ? (
            <div className="card" style={{ borderLeft: '4px solid #f59e0b' }}>
              <div className="block-head">
                <h2>Customer App orders</h2>
                <button className="btn-soft" type="button" onClick={() => go('orders')}>Review orders</button>
              </div>
              <ul className="list">
                {customerAppNotices.slice(0, 4).map((notice) => (
                  <li key={notice.id}>
                    <strong>{notice.title}</strong>
                    <div className="sub">{notice.body}</div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {inventoryNotices.length ? (
            <div className="card" style={{ borderLeft: '4px solid #dc2626' }}>
              <div className="block-head">
                <h2>Stock &amp; expiry alerts</h2>
                <button className="btn-soft" type="button" onClick={() => go('medicines')}>Open products</button>
              </div>
              <ul className="list">
                {inventoryNotices.slice(0, 4).map((notice) => (
                  <li key={notice.id}>
                    <strong>{notice.title}</strong>
                    <div className="sub">{notice.body}</div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* LIVE BUSINESS ACTIVITY */}
      <section className="overview-activity-strip" aria-label="Live business activity">
        <button type="button" className="activity-pill" onClick={() => go('orders')}>
          <span className="activity-dot" style={{ background: '#2563eb' }} />
          <span>Pending orders</span>
          <strong>{pendingOrdersCount}</strong>
        </button>
        <button type="button" className="activity-pill" onClick={() => go('prescriptions')}>
          <span className="activity-dot" style={{ background: '#d97706' }} />
          <span>Pending prescriptions</span>
          <strong>{pendingRxCount}</strong>
        </button>
        <button type="button" className="activity-pill" onClick={() => go('medicines')}>
          <span className="activity-dot" style={{ background: '#e84733' }} />
          <span>Low stock SKUs</span>
          <strong>{lowStockCount}</strong>
        </button>
        <button type="button" className="activity-pill" onClick={() => go('medicines')}>
          <span className="activity-dot" style={{ background: '#e11d48' }} />
          <span>Expiry alerts</span>
          <strong>{expiredCount + soonCount}</strong>
        </button>
      </section>

      {/* ANALYTICS: SALES TREND & ORDER STATUS DONUT */}
      <section className="overview-analytics-grid">
        <article className="card">
          <div className="block-head">
            <div>
              <h2>Sales &amp; returns trend</h2>
              <p className="sub">{dateRange === '7D' || dateRange === '30D' ? `Daily order trend (${dateRange}).` : `Selected store performance (${dateRange}).`}</p>
            </div>
            <div className="legend">
              <span><i className="swatch sales" />Sales</span>
              <span><i className="swatch returns" />Returns</span>
            </div>
          </div>
          <div className="chart-wrap">
            <SalesChart data={activeChartSeries} />
          </div>
        </article>

        <article className="card">
          <h2>Order status distribution</h2>
          <p className="sub">Live breakdown across {rangeFilteredOrders.length} orders ({dateRange}).</p>
          {orderStatusBreakdown.length === 0 ? (
            <div className="empty mt">No orders for this filter.</div>
          ) : (
            <div className="donut-layout mt">
              <div className="donut-wrap">
                {(() => {
                  const total = Math.max(1, rangeFilteredOrders.length)
                  const r = 46
                  const c = 2 * Math.PI * r
                  let offset = 0
                  const hoveredEntry = hoveredStatus
                    ? orderStatusBreakdown.find(([st]) => st === hoveredStatus)
                    : null
                  return (
                    <svg className="donut-svg" viewBox="0 0 124 124" role="img" aria-label="Order status donut chart">
                      <circle cx="62" cy="62" r={r} fill="none" stroke="var(--bar)" strokeWidth="14" />
                      {orderStatusBreakdown.map(([st, count]) => {
                        const segLen = (count / total) * c
                        const dashArray = `${Math.max(2, segLen - 1.5)} ${c}`
                        const dashOffset = -offset
                        offset += segLen
                        const active = hoveredStatus === st
                        return (
                          <circle
                            key={st}
                            cx="62"
                            cy="62"
                            r={r}
                            fill="none"
                            stroke={statusColor(st)}
                            strokeWidth={active ? 17 : 14}
                            strokeDasharray={dashArray}
                            strokeDashoffset={dashOffset}
                            transform="rotate(-90 62 62)"
                            style={{ cursor: 'pointer', transition: 'stroke-width 0.15s ease' }}
                            onMouseEnter={() => setHoveredStatus(st)}
                            onMouseLeave={() => setHoveredStatus(null)}
                            onClick={() => go('orders')}
                          />
                        )
                      })}
                      <text x="62" y="58" textAnchor="middle" className="donut-center-val">
                        {hoveredEntry ? hoveredEntry[1] : rangeFilteredOrders.length}
                      </text>
                      <text x="62" y="73" textAnchor="middle" className="donut-center-lbl">
                        {hoveredEntry ? orderLabel(hoveredEntry[0]) : 'orders'}
                      </text>
                    </svg>
                  )
                })()}
              </div>
              <div className="donut-legend">
                {orderStatusBreakdown.map(([st, count]) => {
                  const pct = Math.round((count / Math.max(1, rangeFilteredOrders.length)) * 100)
                  const active = hoveredStatus === st
                  return (
                    <button
                      key={st}
                      type="button"
                      className={active ? 'donut-legend-row is-on' : 'donut-legend-row'}
                      onMouseEnter={() => setHoveredStatus(st)}
                      onMouseLeave={() => setHoveredStatus(null)}
                      onClick={() => go('orders')}
                    >
                      <span className="donut-legend-left">
                        <i className="donut-dot" style={{ background: statusColor(st) }} />
                        <span>{orderLabel(st)}</span>
                      </span>
                      <strong>{count} ({pct}%)</strong>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="mt" style={{ paddingTop: 12, borderTop: '1px solid var(--line)' }}>
            <div className="limit-top" style={{ marginBottom: 8 }}>
              <strong>Sales channel breakdown ({dateRange})</strong>
              <span className="sub">{channelBreakdown.totalCount} active orders</span>
            </div>
            {channelBreakdown.totalCount === 0 ? (
              <p className="sub">No non-cancelled orders in {dateRange}.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {channelBreakdown.rows.map((row) => {
                  const pct = Math.round((row.count / Math.max(1, channelBreakdown.totalCount)) * 100)
                  const barColor = row.id === 'app' ? 'var(--teal)' : row.id === 'pos' ? 'var(--blue)' : 'var(--amber)'
                  return (
                    <button
                      key={row.id}
                      type="button"
                      className="overview-drill-row"
                      onClick={() => go(row.target)}
                      title={`Open ${row.label}`}
                    >
                      <div className="limit-top" style={{ marginBottom: 4 }}>
                        <span>{row.label}</span>
                        <strong>{row.count} ({pct}%) · {money(row.revenue)}</strong>
                      </div>
                      <div className="track" style={{ height: 6 }}>
                        <span style={{ width: `${pct}%`, background: barColor }} />
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </article>
      </section>

      {/* BRANCH PERFORMANCE & INVENTORY HEALTH */}
      <section className={isStorePortal ? 'erp-stack' : 'grid-2'}>
        {!isStorePortal ? (
        <article className="card">
          <div className="block-head">
            <div>
              <h2>Branch performance</h2>
              <p className="sub">{activeStoreId ? 'Active store' : `${data.locations.length} pharmacy locations · ${dateRange} comparison`}</p>
            </div>
            <div className="btn-row">
              <button className="btn-dark" type="button" onClick={() => setPayoutOpen(true)}><Wallet size={14} /> Payout</button>
              <button className="btn-soft" type="button" onClick={() => setRestockOpen(true)}><RefreshCw size={14} /> Restock</button>
            </div>
          </div>
          <div className="wallet-row mt">
            {data.locations
              .filter((location) => !activeStoreId || location.pharmacyId === activeStoreId)
              .map((location) => (
                <button
                  key={location.pharmacyId}
                  className={store === location.pharmacyId ? 'wallet is-on' : 'wallet'}
                  type="button"
                  onClick={() => {
                    if (!activeStoreId) {
                      if (store === location.pharmacyId) openStore(location.pharmacyId, 'overview')
                      else setStore(location.pharmacyId)
                    }
                  }}
                  title={!activeStoreId ? (store === location.pharmacyId ? `Click again to open ${location.code} workspace` : `Filter by ${location.code}`) : undefined}
                >
                  <span className="code" style={{ background: location.code === 'MDT' || location.code === 'ALI' ? '#ff4d3a' : location.code === 'CHS' || location.code === 'CTY' ? '#2563eb' : '#0f766e' }}>{location.code}</span>
                  <b>{money(location.revenue, 0)}</b>
                  <small>{location.delta}</small>
                  <div className={location.active ? 'tag on' : 'tag off'}>{location.active ? 'Active' : 'Inactive'}</div>
                </button>
              ))}
          </div>

          <div className="branch-bars mt">
            {branchAnalytics.rows.map((row) => {
              const displayRev = row.rangeRevenue > 0 ? row.rangeRevenue : row.revenue
              const barPct = Math.max(displayRev > 0 ? 6 : 0, Math.round((displayRev / branchAnalytics.maxRevenue) * 100))
              return (
                <button
                  key={row.pharmacyId}
                  type="button"
                  className={store === row.pharmacyId ? 'branch-bar-row is-on' : 'branch-bar-row'}
                  onClick={() => {
                    if (!activeStoreId) {
                      setStore((prev) => (prev === row.pharmacyId ? 'all' : row.pharmacyId))
                    }
                  }}
                >
                  <div className="branch-bar-head">
                    <span><strong>{row.code}</strong> · {row.name.replace('Hera ', '')}</span>
                    <span className="branch-bar-meta">
                      {row.rangeOrders} orders · {row.pendingCount} pending · {row.lowStockCount} low stock · <strong>{money(displayRev, 0)}</strong>
                    </span>
                  </div>
                  <div className="track" style={{ height: 7 }}>
                    <span style={{ width: `${barPct}%`, background: row.code === 'ALI' ? '#ff4d3a' : row.code === 'CTY' ? '#2563eb' : 'var(--teal)' }} />
                  </div>
                </button>
              )
            })}
          </div>

          {!activeStoreId && store !== 'all' ? (
            <div className="mt" style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn-soft" onClick={() => openStore(store, 'overview')}>
                Open branch workspace
              </button>
            </div>
          ) : null}
          <div className="mt">
            <div className="limit-top">
              <span>{metrics.dispensed.toLocaleString()} dispensed</span>
              <span>Capacity {metrics.capacity.toLocaleString()}</span>
            </div>
            <div className="track" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} role="meter">
              <span style={{ width: `${progress}%` }} />
            </div>
          </div>
        </article>
        ) : null}

        <article className="card">
          <div className="block-head">
            <div>
              <h2>Inventory &amp; top products</h2>
              <p className="sub">{inventoryHealth.total} SKUs · {fastMovingProducts.items.length ? `Top sellers (${dateRange})` : `Order item breakdown (${dateRange})`}</p>
            </div>
            <button type="button" className="btn-soft" onClick={() => go('medicines')}>Manage stock</button>
          </div>

          <div className="mt">
            <div className="limit-top" style={{ marginBottom: 6 }}>
              <span>Stock status distribution</span>
              <strong>{inventoryHealth.total} SKUs</strong>
            </div>
            <div className="inv-health-bar" role="img" aria-label="Inventory status distribution">
              {inventoryHealth.segments
                .filter((seg) => seg.count > 0)
                .map((seg) => (
                  <span
                    key={seg.key}
                    style={{
                      width: `${(seg.count / Math.max(1, inventoryHealth.total)) * 100}%`,
                      background: seg.color,
                    }}
                    title={`${seg.label}: ${seg.count}`}
                  />
                ))}
            </div>
            <div className="inv-health-legend">
              {inventoryHealth.segments.map((seg) => (
                <span key={seg.key} className="inv-health-chip">
                  <i style={{ background: seg.color }} />
                  {seg.label}: <strong>{seg.count}</strong>
                </span>
              ))}
            </div>
          </div>

          <div className="mt" style={{ paddingTop: 12, borderTop: '1px solid var(--line)' }}>
            <div className="limit-top" style={{ marginBottom: 8 }}>
              <strong>Fast-moving products ({dateRange})</strong>
              <span className="sub">Units sold</span>
            </div>
            {fastMovingProducts.items.length === 0 ? (
              <div className="empty">No item-level sales in {dateRange}.</div>
            ) : (
              <div className="branch-bars">
                {fastMovingProducts.items.map((item) => {
                  const pct = Math.max(8, Math.round((item.qty / fastMovingProducts.maxQty) * 100))
                  return (
                    <button
                      key={item.name}
                      type="button"
                      className="overview-drill-row"
                      onClick={() => go('medicines')}
                    >
                      <div className="limit-top" style={{ marginBottom: 4 }}>
                        <span>{item.name}</span>
                        <strong>{item.qty} sold · {money(item.revenue)}</strong>
                      </div>
                      <div className="track" style={{ height: 6 }}>
                        <span style={{ width: `${pct}%`, background: 'var(--teal)' }} />
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </article>
      </section>

      {/* RECENT ORDERS & EXPIRY ALERTS */}
      <section className="bottom-grid">
        <article className="card">
          <h2>Expiry alerts</h2>
          <p className="sub">
            Expired or expiring ≤ {EXPIRY_SOON_DAYS} days · {activeStore?.name ?? 'All stores'}
          </p>
          {expiryAlerts.length === 0 ? (
            <div className="empty">No batches near expiry.</div>
          ) : (
            <div className="table-wrap table-static">
              <table>
                <thead><tr><th>Medicine</th><th>Batch</th><th>Stock</th><th>Expiry</th><th>Status</th></tr></thead>
                <tbody>
                  {expiryAlerts.slice(0, 8).map((row) => (
                    <tr key={row.id} style={{ cursor: 'pointer' }} onClick={() => go('expiry-reports')} title="Open Expiry Reports">
                      <td>{row.name}</td>
                      <td>{row.batch || '-'}</td>
                      <td>{row.stock}</td>
                      <td>{formatExpiry(row.expiry)}</td>
                      <td>
                        <span className={row.state === 'expired' ? 'tag off' : 'tag on'}>
                          {expiryLabel(row.expiry)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="card">
          <div className="table-head">
            <h2>Recent orders</h2>
            <div className="table-tools">
              <label className="search">
                <span className="sr-only">Search orders</span>
                <input placeholder="Search" value={query} onChange={(event) => setQuery(event.target.value)} />
              </label>
              <select className="select" value={status} onChange={(event) => setStatus(event.target.value as OrderStatus | 'all')} aria-label="Filter status">
                <option value="all">All statuses</option>
                <option value="placed">Placed</option>
                <option value="preparing">Preparing</option>
                <option value="ready_for_pickup">Ready pickup</option>
                <option value="collected">Collected</option>
                <option value="out_for_delivery">On the way</option>
                <option value="delivered">Delivered</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>
          <OrderTable orders={orders.slice(0, 6)} onOpen={setOpenId} />
        </article>
      </section>

      <OrderDetail order={openOrder} onClose={() => setOpenId(null)} />
      <Modal open={payoutOpen} title="Record a payout" subtitle="Saves to the admin ledger for this session’s connected API." onClose={() => setPayoutOpen(false)}>
        <label className="field">Amount
          <input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
        </label>
        <label className="field">Note
          <input value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={() => setPayoutOpen(false)}>Cancel</button>
          <button
            className="btn-dark"
            type="button"
            onClick={() => {
              const value = Number(amount)
              void recordPayout(value, note).then((ok) => {
                if (ok) setPayoutOpen(false)
              })
            }}
          >
            Save payout
          </button>
        </div>
      </Modal>
      <Modal open={restockOpen} title="Restock a medicine" subtitle="Units are added to the catalog immediately." onClose={() => setRestockOpen(false)}>
        <label className="field">Medicine
          <select value={medicineId} onChange={(event) => setMedicineId(event.target.value)}>
            {scopedMeds.map((medicine) => (
              <option key={medicine.id} value={medicine.id}>{medicine.name} · {medicine.stock} in stock</option>
            ))}
          </select>
        </label>
        <label className="field">Quantity
          <input inputMode="numeric" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
        </label>
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={() => setRestockOpen(false)}>Cancel</button>
          <button
            className="btn-dark"
            type="button"
            onClick={() => {
              void restock(medicineId, Number(quantity)).then((ok) => {
                if (ok) setRestockOpen(false)
              })
            }}
          >
            Add stock
          </button>
        </div>
      </Modal>
    </div>
  )
}
