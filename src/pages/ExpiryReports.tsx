import { useEffect, useMemo, useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import { calendarDaysLeft, expiryLabel, expiryState, formatExpiry } from '../lib/expiry-Status'
import { money } from '../lib/format'
import { apiFetch } from '../services/http'

interface InventoryForecastPayload {
  windowDays: number
  leadDays: number
  summary: {
    totalSkus: number
    totalBatches: number
    expiredBatches: number
    expiring30d: number
    expiring60d: number
    expiring90d: number
    expiredCostValue: number
    nearExpiryCostValue: number
    costDataAvailable: boolean
    slowMovingCount: number
    deadStockCount: number
    stockoutRiskCount: number
  }
  batches: Array<{
    batchId: string
    storeCode: string
    storeName: string
    name: string
    sku: string
    batchNumber: string
    expiry: string
    daysLeft: number | null
    expiryBucket: string
    qtyOnHand: number
    unitCost: number | null
    costValue: number | null
    retailValue: number
  }>
  reorderRecommendations: Array<{
    productId: string
    storeCode: string
    storeName: string
    name: string
    sku: string
    stockOnHand: number
    unitsSoldWindow: number
    dailyVelocity: number
    daysOfCover: number | null
    suggestedOrderQty: number
    stockoutRisk: 'critical' | 'high' | 'medium' | 'low'
    calculationNote: string
  }>
  slowAndDeadStock: Array<{
    productId: string
    storeCode: string
    storeName: string
    name: string
    sku: string
    stockOnHand: number
    unitsSoldWindow: number
    classification: 'dead_stock' | 'slow_moving'
    retailTieUp: number
  }>
  branchRisk: Array<{
    storeId: string
    storeCode: string
    storeName: string
    skus: number
    outOfStock: number
    lowStock: number
    expiredBatches: number
    nearExpiryBatches: number
  }>
}

export function ExpiryReportsPage() {
  const { snapshot, activeStoreId, go } = useDashboard()
  const [windowDays, setWindowDays] = useState<'expired' | '30' | '60' | '90'>('90')
  const [q, setQ] = useState('')
  const [forecast, setForecast] = useState<InventoryForecastPayload | null>(null)
  const [forecastTab, setForecastTab] = useState<'reorder' | 'batches' | 'slow' | 'branches'>('reorder')
  const [leadDays, setLeadDays] = useState(7)

  useEffect(() => {
    let cancelled = false
    const params = new URLSearchParams({ windowDays: '30', leadDays: String(leadDays) })
    if (activeStoreId) params.set('storeId', activeStoreId)
    apiFetch(`/admin/erp/intelligence/inventory-forecast?${params.toString()}`)
      .then((res) => {
        if (!cancelled) setForecast(res as InventoryForecastPayload)
      })
      .catch(() => {
        if (!cancelled) setForecast(null)
      })
    return () => {
      cancelled = true
    }
  }, [activeStoreId, leadDays])

  const rows = useMemo(() => {
    const meds = (snapshot?.medicines ?? []).filter((m) => !activeStoreId || m.storeId === activeStoreId)
    const term = q.trim().toLowerCase()
    return meds
      .map((m) => ({
        ...m,
        state: expiryState(m.expiry),
        days: calendarDaysLeft(m.expiry),
      }))
      .filter((m) => {
        if (m.stock <= 0) return false
        if (windowDays === 'expired') return m.state === 'expired'
        const limit = Number(windowDays)
        return m.state === 'expired' || (m.days !== null && m.days <= limit)
      })
      .filter((m) => !term || `${m.name} ${m.sku} ${m.batch}`.toLowerCase().includes(term))
      .sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999))
  }, [snapshot?.medicines, activeStoreId, windowDays, q])

  function exportCsv() {
    const header = ['Name', 'SKU', 'Store', 'Batch', 'Stock', 'Price', 'Expiry', 'Status']
    const lines = rows.map((r) => [
      r.name,
      r.sku,
      r.storeName ?? '',
      r.batch,
      String(r.stock),
      String(r.price),
      formatExpiry(r.expiry),
      expiryLabel(r.expiry),
    ])
    const csv = [header, ...lines]
      .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `hera-expiry-report-${windowDays}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="erp-stack">
      <div className="erp-page-head no-print">
        <div>
          <h1 className="erp-h1">Expiry Reports</h1>
          <p className="erp-sub">
            Live expired and near-expiry medicine batches in stock across {activeStoreId ? 'this branch' : 'all branches'}.
          </p>
        </div>
        <div className="erp-topbar-right">
          <button type="button" className="erp-pill-btn" onClick={() => go('medicines')}>
            Open Medicines
          </button>
          <button type="button" className="erp-pill-btn" onClick={() => window.print()}>
            <Printer size={13} /> Print
          </button>
          <button type="button" className="btn-dark" onClick={exportCsv} disabled={!rows.length}>
            <Download size={14} /> Export CSV
          </button>
        </div>
      </div>

      <div className="card print-area">
        <div className="toolbar no-print">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search medicine, SKU, or batch..." />
          <select value={windowDays} onChange={(e) => setWindowDays(e.target.value as typeof windowDays)}>
            <option value="expired">Expired only</option>
            <option value="30">Expired &amp; ≤ 30 days</option>
            <option value="60">Expired &amp; ≤ 60 days</option>
            <option value="90">Expired &amp; ≤ 90 days</option>
          </select>
        </div>

        <p className="sub">{rows.length} batch(es) matching filter</p>

        {!rows.length ? (
          <div className="empty mt">No batches expired or expiring within this window.</div>
        ) : (
          <div className="table-wrap mt">
            <table>
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th>SKU</th>
                  <th>Branch</th>
                  <th>Batch</th>
                  <th>Stock</th>
                  <th>Value</th>
                  <th>Expiry</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.name}</strong></td>
                    <td>{r.sku}</td>
                    <td>{r.storeName ?? '—'}</td>
                    <td>{r.batch || '—'}</td>
                    <td>{r.stock}</td>
                    <td>{money(r.price * r.stock)}</td>
                    <td>{formatExpiry(r.expiry)}</td>
                    <td>
                      <span className={r.state === 'expired' ? 'tag off' : 'tag on'}>
                        {expiryLabel(r.expiry)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {forecast ? (
        <div className="card no-print">
          <div className="block-head" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2>Smart Expiry &amp; Stock Forecasting</h2>
              <p className="sub">
                Forecasts computed from last {forecast.windowDays}d sales velocity and active batch records.
              </p>
            </div>
            <div className="btn-row">
              <label className="sub" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                Lead time
                <select value={leadDays} onChange={(e) => setLeadDays(Number(e.target.value))}>
                  <option value={3}>3 days</option>
                  <option value={7}>7 days</option>
                  <option value={14}>14 days</option>
                </select>
              </label>
              <button type="button" className="btn-soft" onClick={() => go('purchasing')}>
                Open Purchasing
              </button>
            </div>
          </div>

          <div className="erp-kpi-grid mt">
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Expired Batches</span>
              <div className="erp-kpi-val">{forecast.summary.expiredBatches}</div>
              <span className="erp-kpi-hint">
                {forecast.summary.costDataAvailable ? `Cost: ${money(forecast.summary.expiredCostValue)}` : 'Cost data not recorded'}
              </span>
            </div>
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Near Expiry (0–90d)</span>
              <div className="erp-kpi-val">
                {forecast.summary.expiring30d + forecast.summary.expiring60d + forecast.summary.expiring90d}
              </div>
              <span className="erp-kpi-hint">
                {forecast.summary.expiring30d} ≤30d · {forecast.summary.expiring60d} ≤60d · {forecast.summary.expiring90d} ≤90d
              </span>
            </div>
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Stockout Risk SKUs</span>
              <div className="erp-kpi-val">{forecast.summary.stockoutRiskCount}</div>
              <span className="erp-kpi-hint">Critical or high depletion risk</span>
            </div>
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Slow / Dead Stock</span>
              <div className="erp-kpi-val">
                {forecast.summary.slowMovingCount + forecast.summary.deadStockCount}
              </div>
              <span className="erp-kpi-hint">
                {forecast.summary.deadStockCount} dead · {forecast.summary.slowMovingCount} slow ({forecast.windowDays}d)
              </span>
            </div>
          </div>

          <div className="btn-row mt" style={{ flexWrap: 'wrap', gap: 6 }}>
            {([
              ['reorder', 'Reorder Forecast'],
              ['batches', 'Batch Expiry Valuation'],
              ['slow', 'Slow & Dead Stock'],
              ['branches', 'Branch Risk'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={forecastTab === id ? 'chip is-on' : 'chip'}
                onClick={() => setForecastTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {forecastTab === 'reorder' ? (
            <div className="table-wrap table-static mt">
              <table>
                <thead>
                  <tr>
                    <th>Medicine</th>
                    <th>Branch</th>
                    <th>On Hand</th>
                    <th>30d Sold</th>
                    <th>Cover</th>
                    <th>Suggested Qty</th>
                    <th>Risk &amp; Formula</th>
                  </tr>
                </thead>
                <tbody>
                  {forecast.reorderRecommendations.slice(0, 20).map((r) => (
                    <tr key={r.productId}>
                      <td><strong>{r.name}</strong><div className="sub">{r.sku}</div></td>
                      <td>{r.storeCode}</td>
                      <td>{r.stockOnHand}</td>
                      <td>{r.unitsSoldWindow}</td>
                      <td>{r.daysOfCover !== null ? `${r.daysOfCover}d` : '—'}</td>
                      <td><strong>{r.suggestedOrderQty}</strong></td>
                      <td>
                        <span className={r.stockoutRisk === 'critical' || r.stockoutRisk === 'high' ? 'tag off' : 'tag on'}>
                          {r.stockoutRisk}
                        </span>
                        <div className="sub">{r.calculationNote}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : forecastTab === 'batches' ? (
            <div className="table-wrap table-static mt">
              <table>
                <thead>
                  <tr>
                    <th>Batch</th>
                    <th>Branch</th>
                    <th>Qty</th>
                    <th>Expiry</th>
                    <th>Bucket</th>
                    <th>Unit Cost</th>
                    <th>Retail Value</th>
                  </tr>
                </thead>
                <tbody>
                  {forecast.batches.slice(0, 25).map((b) => (
                    <tr key={b.batchId}>
                      <td><strong>{b.name}</strong><div className="sub">{b.sku} · {b.batchNumber || '—'}</div></td>
                      <td>{b.storeCode}</td>
                      <td>{b.qtyOnHand}</td>
                      <td>{formatExpiry(b.expiry)}</td>
                      <td><span className={b.expiryBucket === 'expired' ? 'tag off' : 'tag on'}>{b.expiryBucket}</span></td>
                      <td>{b.unitCost !== null ? money(b.unitCost) : 'Not recorded'}</td>
                      <td>{money(b.retailValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : forecastTab === 'slow' ? (
            <div className="table-wrap table-static mt">
              <table>
                <thead>
                  <tr>
                    <th>Medicine</th>
                    <th>Branch</th>
                    <th>On Hand</th>
                    <th>30d Sold</th>
                    <th>Status</th>
                    <th>Retail Tie-Up</th>
                  </tr>
                </thead>
                <tbody>
                  {forecast.slowAndDeadStock.slice(0, 25).map((s) => (
                    <tr key={s.productId}>
                      <td><strong>{s.name}</strong><div className="sub">{s.sku}</div></td>
                      <td>{s.storeCode}</td>
                      <td>{s.stockOnHand}</td>
                      <td>{s.unitsSoldWindow}</td>
                      <td><span className={s.classification === 'dead_stock' ? 'tag off' : 'tag'}>{s.classification.replace('_', ' ')}</span></td>
                      <td>{money(s.retailTieUp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="table-wrap table-static mt">
              <table>
                <thead>
                  <tr>
                    <th>Branch</th>
                    <th>SKUs</th>
                    <th>Out of Stock</th>
                    <th>Low Stock</th>
                    <th>Expired Batches</th>
                    <th>Near Expiry (≤90d)</th>
                  </tr>
                </thead>
                <tbody>
                  {forecast.branchRisk.map((br) => (
                    <tr key={br.storeId}>
                      <td><strong>{br.storeCode}</strong> · {br.storeName}</td>
                      <td>{br.skus}</td>
                      <td>{br.outOfStock}</td>
                      <td>{br.lowStock}</td>
                      <td>{br.expiredBatches}</td>
                      <td>{br.nearExpiryBatches}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
