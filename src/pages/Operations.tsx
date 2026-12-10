import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Toggle } from '../components/Toggle'
import { useDashboard } from '../context/DashboardContext'
import { money } from '../lib/format'
import { apiFetch } from '../services/http'

interface StockRow {
  productId: string
  name: string
  sku: string
  storeName: string
  stock: number
  threshold: number
  sold30: number
  suggestedQty: number
}

interface ExpiryRow {
  batchId: string
  name: string
  storeName: string
  batchNumber: string
  quantity: number
  expiry: string
  daysLeft: number | null
  state: 'expired' | 'd30' | 'd60' | 'd90'
}

interface Summary {
  asOf: string
  prescriptions: {
    pending: number
    needsPhoto: number
    items: { number: string; customerName: string; storeName: string; status: string; submittedAt: string }[]
  }
  dispatch: {
    awaitingAssignment: number
    assigned: number
    inTransit: number
    approvedRiders: number
    pendingRiders: number
    items: { number: string; storeName: string; createdAt: string }[]
  }
  payouts: { pendingCount: number; pendingAmount: number; approvedToday: number }
  stock: { lowCount: number; outOfStock: number; items: StockRow[] }
  expiry: { expired: number; within30: number; within60: number; within90: number; items: ExpiryRow[] }
  purchaseSuggestions: StockRow[]
  promotions: { activeVouchers: number; redemptions7d: number; discount7d: number; pointsIssued7d: number }
}

interface Config {
  dispatchEnabled: boolean
  dispatchMaxActiveOrders: number
  dispatchMaxDistanceKm: number
  dispatchAvgSpeedKmh: number
  dispatchLoadMinutes: number
}

interface Candidate {
  riderId: string
  name: string
  activeOrders: number
  distanceKm: number | null
  etaMinutes: number
  qualifies: boolean
  reason: string
}

const EXPIRY_LABEL: Record<ExpiryRow['state'], string> = {
  expired: 'Expired',
  d30: '30 days',
  d60: '60 days',
  d90: '90 days',
}

function whenText(value: string) {
  return new Date(value).toLocaleString()
}

function Stat({ label, value, note, onClick }: { label: string; value: string | number; note?: string; onClick?: () => void }) {
  return (
    <article className="card" style={{ cursor: onClick ? 'pointer' : 'default' }} onClick={onClick}>
      <span className="card-label">{label}</span>
      <h2 style={{ margin: '6px 0 2px' }}>{value}</h2>
      {note ? <p className="sub">{note}</p> : null}
    </article>
  )
}

export function OperationsPage() {
  const { activeStoreId, go, notify } = useDashboard()
  const [data, setData] = useState<Summary | null>(null)
  const [config, setConfig] = useState<Config | null>(null)
  const [riders, setRiders] = useState<Candidate[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const storeQuery = activeStoreId ? `?storeId=${encodeURIComponent(activeStoreId)}` : ''

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [summary, cfg] = (await Promise.all([
        apiFetch(`/admin/operations/summary${storeQuery}`),
        apiFetch('/admin/operations/config'),
      ])) as [Summary, { config: Config }]
      setData(summary)
      setConfig(cfg.config)
      if (activeStoreId) {
        const preview = (await apiFetch(`/admin/operations/dispatch-preview?storeId=${encodeURIComponent(activeStoreId)}`)) as {
          riders: Candidate[]
        }
        setRiders(preview.riders)
      } else {
        setRiders([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the dashboard')
    } finally {
      setLoading(false)
    }
  }, [storeQuery, activeStoreId])

  useEffect(() => {
    void load()
  }, [load])

  async function saveConfig() {
    if (!config) return
    setSaving(true)
    try {
      await apiFetch('/admin/operations/config', { method: 'PUT', body: JSON.stringify(config) })
      notify('Dispatch rules saved')
      void load()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save the rules')
    } finally {
      setSaving(false)
    }
  }

  function setNumber(key: keyof Config, value: string) {
    if (!config) return
    setConfig({ ...config, [key]: Number(value) })
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Operations</h1>
          <p className="sub">
            Prescription approvals, rider assignment, payouts, stock, expiring batches and promotions in one place.
          </p>
        </div>
        <button className="btn-soft" type="button" disabled={loading} onClick={() => void load()}>
          <RefreshCw size={15} /> {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {error ? <p className="sub" role="alert">{error}</p> : null}
      {!data && loading ? <p className="sub">Loading…</p> : null}

      {data ? (
        <>
          <section className="report-grid">
            <Stat label="Prescriptions to review" value={data.prescriptions.pending + data.prescriptions.needsPhoto} note={`${data.prescriptions.needsPhoto} need a clearer photo`} onClick={() => go('prescriptions')} />
            <Stat label="Orders awaiting a rider" value={data.dispatch.awaitingAssignment} note={`${data.dispatch.inTransit} in transit`} onClick={() => go('riders')} />
            <Stat label="Payouts pending" value={money(data.payouts.pendingAmount)} note={`${data.payouts.pendingCount} deliveries`} onClick={() => go('payouts')} />
            <Stat label="Low stock" value={data.stock.lowCount} note={`${data.stock.outOfStock} out of stock`} />
            <Stat label="Expired batches" value={data.expiry.expired} note={`${data.expiry.within30} expire within 30 days`} />
            <Stat label="Active vouchers" value={data.promotions.activeVouchers} note={`${data.promotions.redemptions7d} used in 7 days`} onClick={() => go('loyalty')} />
          </section>

          <section className="report-grid">
            <article className="card">
              <h2>Pending prescriptions</h2>
              {data.prescriptions.items.length === 0 ? <p className="sub">Nothing waiting for review.</p> : (
                <div className="table-wrap table-static">
                  <table>
                    <thead><tr><th>Request</th><th>Customer</th><th>Store</th><th>Submitted</th></tr></thead>
                    <tbody>
                      {data.prescriptions.items.map((row) => (
                        <tr key={row.number}>
                          <td>{row.number}</td><td>{row.customerName}</td><td>{row.storeName}</td><td>{whenText(row.submittedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>

            <article className="card">
              <h2>Rider assignment</h2>
              <p className="sub">
                {data.dispatch.approvedRiders} active riders · {data.dispatch.pendingRiders} waiting for approval · {data.dispatch.assigned} assigned, not yet picked up
              </p>
              {data.dispatch.items.length === 0 ? <p className="sub">Every delivery order has a rider.</p> : (
                <div className="table-wrap table-static">
                  <table>
                    <thead><tr><th>Order</th><th>Store</th><th>Placed</th></tr></thead>
                    <tbody>
                      {data.dispatch.items.map((row) => (
                        <tr key={row.number}><td>{row.number}</td><td>{row.storeName}</td><td>{whenText(row.createdAt)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          </section>

          <section className="report-grid">
            <article className="card">
              <h2>Low stock alerts</h2>
              {data.stock.items.length === 0 ? <p className="sub">All medicines are above their alert level.</p> : (
                <div className="table-wrap table-static">
                  <table>
                    <thead><tr><th>Medicine</th><th>Store</th><th>Stock</th><th>Alert at</th></tr></thead>
                    <tbody>
                      {data.stock.items.map((row) => (
                        <tr key={row.productId}>
                          <td>{row.name}<p className="sub">{row.sku}</p></td><td>{row.storeName}</td>
                          <td><span className={row.stock <= 0 ? 'tag off' : 'tag on'}>{row.stock}</span></td><td>{row.threshold}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>

            <article className="card">
              <h2>Purchase suggestions</h2>
              <p className="sub">Based on the last 30 days of sales and each medicine's alert level.</p>
              {data.purchaseSuggestions.length === 0 ? <p className="sub">No purchases needed right now.</p> : (
                <div className="table-wrap table-static">
                  <table>
                    <thead><tr><th>Medicine</th><th>Store</th><th>Sold (30d)</th><th>Order</th></tr></thead>
                    <tbody>
                      {data.purchaseSuggestions.map((row) => (
                        <tr key={row.productId}><td>{row.name}</td><td>{row.storeName}</td><td>{row.sold30}</td><td><b>{row.suggestedQty}</b></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <button className="btn-soft" type="button" onClick={() => go('purchasing')}>Open purchasing</button>
            </article>
          </section>

          <article className="card">
            <h2>Expiring batches</h2>
            <p className="sub">
              Expired: {data.expiry.expired} · within 30 days: {data.expiry.within30} · within 60: {data.expiry.within60} · within 90: {data.expiry.within90}
            </p>
            {data.expiry.items.length === 0 ? <p className="sub">No batch expires within 90 days.</p> : (
              <div className="table-wrap table-static">
                <table>
                  <thead><tr><th>Medicine</th><th>Store</th><th>Batch</th><th>Qty</th><th>Expiry</th><th>Status</th></tr></thead>
                  <tbody>
                    {data.expiry.items.map((row) => (
                      <tr key={row.batchId}>
                        <td>{row.name}</td><td>{row.storeName}</td><td>{row.batchNumber || '—'}</td><td>{row.quantity}</td><td>{row.expiry}</td>
                        <td><span className={row.state === 'expired' ? 'tag off' : 'tag on'}>{EXPIRY_LABEL[row.state]}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>

          {config ? (
            <article className="card">
              <h2>Auto-dispatch rules</h2>
              <p className="sub">
                New delivery orders go to the qualifying rider with the lowest ETA. If nobody qualifies, the previous rule applies (primary rider, then any approved rider).
              </p>
              <div className="control-row" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Toggle on={config.dispatchEnabled} label="Smart dispatch" onClick={() => setConfig({ ...config, dispatchEnabled: !config.dispatchEnabled })} />
                <span>{config.dispatchEnabled ? 'Smart dispatch is on' : 'Smart dispatch is off'}</span>
              </div>
              <label className="field">Max active orders per rider
                <input type="number" min={1} value={config.dispatchMaxActiveOrders} onChange={(event) => setNumber('dispatchMaxActiveOrders', event.target.value)} />
              </label>
              <label className="field">Max distance from the store (km)
                <input type="number" min={1} value={config.dispatchMaxDistanceKm} onChange={(event) => setNumber('dispatchMaxDistanceKm', event.target.value)} />
              </label>
              <label className="field">Average rider speed (km/h)
                <input type="number" min={5} value={config.dispatchAvgSpeedKmh} onChange={(event) => setNumber('dispatchAvgSpeedKmh', event.target.value)} />
              </label>
              <label className="field">Extra minutes per active order
                <input type="number" min={0} value={config.dispatchLoadMinutes} onChange={(event) => setNumber('dispatchLoadMinutes', event.target.value)} />
              </label>
              <button className="btn-dark" type="button" disabled={saving} onClick={() => void saveConfig()}>
                {saving ? 'Saving…' : 'Save rules'}
              </button>

              {activeStoreId ? (
                <>
                  <h3 style={{ marginTop: 18 }}>Current ranking for this store</h3>
                  {riders.length === 0 ? <p className="sub">No approved riders in this store.</p> : (
                    <div className="table-wrap table-static">
                      <table>
                        <thead><tr><th>Rider</th><th>Active orders</th><th>Distance</th><th>ETA</th><th>Status</th></tr></thead>
                        <tbody>
                          {riders.map((row) => (
                            <tr key={row.riderId}>
                              <td>{row.name}</td><td>{row.activeOrders}</td>
                              <td>{row.distanceKm == null ? 'No GPS yet' : `${row.distanceKm.toFixed(1)} km`}</td>
                              <td>{row.etaMinutes} min</td>
                              <td><span className={row.qualifies ? 'tag on' : 'tag off'}>{row.qualifies ? 'Qualifies' : row.reason}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : (
                <p className="sub">Open a store workspace to see its live rider ranking.</p>
              )}
            </article>
          ) : null}
        </>
      ) : null}
    </>
  )
}
