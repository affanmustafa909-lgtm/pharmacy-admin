import { useEffect, useMemo, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, RefreshCw, ScanLine, ShoppingBag, Star, Wallet } from 'lucide-react'
import { CountUp } from '../components/CountUp'
import { Modal } from '../components/Modal'
import { OrderDetail } from '../components/OrderDetail'
import { OrderTable } from '../components/OrderTable'
import { SalesChart } from '../components/SalesChart'
import { useDashboard } from '../context/DashboardContext'
import { deltaText, money } from '../lib/format'
import { EXPIRY_SOON_DAYS, calendarDaysLeft, expiryLabel, expiryState, formatExpiry } from '../lib/expiry-Status'
import type { OrderStatus } from '../types'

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
  const { snapshot, recordPayout, restock, activeStoreId, activeStore, go } = useDashboard()
  const data = snapshot!
  const customerAppNotices = data.notices.filter(
    (notice) =>
      !notice.read &&
      (notice.kind === 'customer_app_order' || /customer app/i.test(notice.title) || /customer app/i.test(notice.body)),
  )
  const inventoryNotices = data.notices.filter(
    (notice) => !notice.read && (notice.kind === 'low_stock' || notice.kind === 'expiry'),
  )
  const [store, setStore] = useState(activeStoreId ?? 'all')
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

  const orders = useMemo(() => {
    return scopedOrders.filter((order) => {
      const statusOk = status === 'all' || order.status === status
      const text = `${order.id} ${order.customerName} ${order.itemSummary}`.toLowerCase()
      return statusOk && text.includes(query.trim().toLowerCase())
    })
  }, [scopedOrders, query, status])

  const pendingOrdersCount = scopedOrders.filter((o) =>
    ['placed', 'preparing', 'ready_for_pickup', 'out_for_delivery'].includes(o.status),
  ).length
  const completedOrdersCount = scopedOrders.filter((o) =>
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
    scopedOrders.forEach((o) => {
      counts[o.status] = (counts[o.status] ?? 0) + 1
    })
    return Object.entries(counts)
  }, [scopedOrders])

  const progress = Math.min(100, Math.round((metrics.dispensed / Math.max(1, metrics.capacity)) * 100))
  const openOrder = data.orders.find((order) => order.id === openId) ?? null

  return (
    <div className="erp-stack">
      <div className="erp-page-head">
        <div>
          <h1 className="erp-h1">
            {activeStore ? `${activeStore.name} Overview` : 'Executive Dashboard'}
          </h1>
          <p className="erp-sub">
            {activeStore
              ? `Real-time retail, inventory, prescription, and fulfillment metrics for ${activeStore.name}.`
              : `Real-time retail, inventory, scanner verification, and branch performance across Hera Pharmacy.`}
          </p>
        </div>

        <div className="erp-topbar-right">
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
          <button type="button" className="erp-pill-btn" onClick={() => go('pharmacies')}>
            Pharmacies
          </button>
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

      {/* SALES & REVENUE */}
      <section>
        <div className="erp-section-label">Sales &amp; Revenue</div>
        <div className="erp-kpi-grid">
          <div className="erp-kpi-card highlight">
            <span className="erp-kpi-label">Net Sales</span>
            <div className="erp-kpi-val"><CountUp value={metrics.netSales} money decimals={2} /></div>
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
            <span className="erp-kpi-label">Total Orders</span>
            <div className="erp-kpi-val">{scopedOrders.length}</div>
            <span className="erp-kpi-hint">{pendingOrdersCount} active · {completedOrdersCount} completed</span>
          </button>
          <button type="button" className="erp-kpi-card" onClick={() => go('customers')} style={{ cursor: 'pointer' }}>
            <span className="erp-kpi-label">Registered Customers</span>
            <div className="erp-kpi-val">{data.customers.length}</div>
            <span className="erp-kpi-hint">Verified app accounts</span>
          </button>
          <button type="button" className="erp-kpi-card" onClick={() => go('pharmacies')} style={{ cursor: 'pointer' }}>
            <span className="erp-kpi-label">Active Stores</span>
            <div className="erp-kpi-val">{activeStoresCount}</div>
            <span className="erp-kpi-hint">{data.pharmacies.length} total branches</span>
          </button>
          <button type="button" className="erp-kpi-card" onClick={() => go('prescriptions')} style={{ cursor: 'pointer' }}>
            <span className="erp-kpi-label">Pending Prescriptions</span>
            <div className="erp-kpi-val">{pendingRxCount}</div>
            <span className="erp-kpi-hint">{data.prescriptions.length} total photo requests</span>
          </button>
          <button type="button" className="erp-kpi-card" onClick={() => go('medicines')} style={{ cursor: 'pointer' }}>
            <span className="erp-kpi-label">Low Stock Alerts</span>
            <div className="erp-kpi-val">{lowStockCount}</div>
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

      {/* ANALYTICS, BRANCH PERFORMANCE & ORDER DISTRIBUTION */}
      <section className="grid-3">
        <article className="card">
          <div className="block-head">
            <div>
              <h2>Branch performance</h2>
              <p className="sub">{activeStoreId ? 'Active store' : `${data.locations.length} pharmacy locations`}</p>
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
                  onClick={() => { if (!activeStoreId) setStore(location.pharmacyId) }}
                >
                  <span className="code" style={{ background: location.code === 'MDT' || location.code === 'ALI' ? '#ff4d3a' : location.code === 'CHS' || location.code === 'CTY' ? '#2563eb' : '#0f766e' }}>{location.code}</span>
                  <b>{money(location.revenue, 0)}</b>
                  <small>{location.delta}</small>
                  <div className={location.active ? 'tag on' : 'tag off'}>{location.active ? 'Active' : 'Inactive'}</div>
                </button>
              ))}
          </div>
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

        <article className="card">
          <h2>Order status distribution</h2>
          <p className="sub">Live breakdown across {scopedOrders.length} orders.</p>
          {orderStatusBreakdown.length === 0 ? (
            <div className="empty mt">No orders for this filter.</div>
          ) : (
            <div className="mt" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {orderStatusBreakdown.map(([st, count]) => {
                const pct = Math.round((count / Math.max(1, scopedOrders.length)) * 100)
                return (
                  <div key={st}>
                    <div className="limit-top" style={{ marginBottom: 4 }}>
                      <span style={{ textTransform: 'capitalize' }}>{st.replace(/_/g, ' ')}</span>
                      <strong>{count} ({pct}%)</strong>
                    </div>
                    <div className="track" style={{ height: 7 }}>
                      <span style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </article>

        <article className="card">
          <div className="block-head">
            <div>
              <h2>Sales &amp; returns trend</h2>
              <p className="sub">Selected store performance.</p>
            </div>
            <div className="legend">
              <span><i className="swatch sales" />Sales</span>
              <span><i className="swatch returns" />Returns</span>
            </div>
          </div>
          <div className="chart-wrap">
            <SalesChart data={chart} />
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
                    <tr key={row.id}>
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
