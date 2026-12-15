import { useCallback, useEffect, useState } from 'react'
import { Clock, Lock } from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import { formatWhen, money } from '../lib/format'
import { apiFetch } from '../services/http'

interface CashShiftRow {
  id: string
  storeId: string
  status: 'open' | 'closed'
  openingCash: number
  cashSales: number
  refundsTotal: number
  expectedCash: number
  countedCash: number | null
  variance: number | null
  notes: string
  openedAt: string
  closedAt: string | null
}

export function ShiftsPage() {
  const { snapshot, activeStoreId, notify } = useDashboard()
  const stores = snapshot?.pharmacies ?? []
  const [storeId, setStoreId] = useState(activeStoreId || stores[0]?.id || '')
  const effectiveStoreId = activeStoreId || storeId || stores[0]?.id || ''

  const [shifts, setShifts] = useState<CashShiftRow[]>([])
  const [loading, setLoading] = useState(true)
  const [openingCash, setOpeningCash] = useState('0')
  const [openNotes, setOpenNotes] = useState('')
  const [countedCash, setCountedCash] = useState('')
  const [closeNotes, setCloseNotes] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!effectiveStoreId) {
      setShifts([])
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const res = (await apiFetch(`/admin/erp/shifts?storeId=${encodeURIComponent(effectiveStoreId)}`)) as {
        items: CashShiftRow[]
      }
      setShifts(res.items)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load shifts')
    } finally {
      setLoading(false)
    }
  }, [effectiveStoreId, notify])

  useEffect(() => {
    void load()
  }, [load])

  const openShift = shifts.find((s) => s.status === 'open') ?? null

  async function handleOpen(e: React.FormEvent) {
    e.preventDefault()
    if (!effectiveStoreId) return
    setBusy(true)
    try {
      await apiFetch('/admin/erp/shifts/open', {
        method: 'POST',
        body: JSON.stringify({
          storeId: effectiveStoreId,
          openingCash: Number(openingCash) || 0,
          notes: openNotes.trim() || undefined,
        }),
      })
      notify('Shift opened')
      setOpenNotes('')
      await load()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not open shift')
    } finally {
      setBusy(false)
    }
  }

  async function handleClose(e: React.FormEvent) {
    e.preventDefault()
    if (!openShift) return
    const counted = Number(countedCash)
    if (!Number.isFinite(counted) || counted < 0) {
      notify('Enter a valid counted cash amount')
      return
    }
    setBusy(true)
    try {
      await apiFetch(`/admin/erp/shifts/${encodeURIComponent(openShift.id)}/close`, {
        method: 'POST',
        body: JSON.stringify({
          countedCash: counted,
          notes: closeNotes.trim() || undefined,
        }),
      })
      notify('Day closing & shift reconciliation saved')
      setCountedCash('')
      setCloseNotes('')
      await load()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not close shift')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="erp-stack">
      <div className="erp-page-head">
        <div>
          <h1 className="erp-h1">Shifts &amp; Day Closing</h1>
          <p className="erp-sub">Open cashier shifts, track live cash sales &amp; returns, and reconcile day closing.</p>
        </div>
        {!activeStoreId ? (
          <select className="select" value={effectiveStoreId} onChange={(e) => setStoreId(e.target.value)} aria-label="Branch">
            {stores.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        ) : null}
      </div>

      {openShift ? (
        <div className="card">
          <div className="block-head">
            <div>
              <h2>
                <Clock size={16} style={{ marginRight: 6, verticalAlign: '-2px', color: '#0f766e' }} />
                Active Open Shift
              </h2>
              <p className="sub">Opened {formatWhen(openShift.openedAt)}</p>
            </div>
            <span className="erp-badge erp-badge-green">Open</span>
          </div>

          <div className="erp-kpi-grid mt">
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Opening Cash</span>
              <div className="erp-kpi-val">{money(openShift.openingCash)}</div>
            </div>
            <div className="erp-kpi-card highlight">
              <span className="erp-kpi-label">Cash &amp; POS Sales</span>
              <div className="erp-kpi-val">{money(openShift.cashSales)}</div>
            </div>
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Sales Returns</span>
              <div className="erp-kpi-val">{money(openShift.refundsTotal)}</div>
            </div>
            <div className="erp-kpi-card highlight">
              <span className="erp-kpi-label">Expected Drawer Cash</span>
              <div className="erp-kpi-val">{money(openShift.expectedCash)}</div>
            </div>
          </div>

          <form onSubmit={(e) => void handleClose(e)} className="scan-detail-section mt">
            <h3>
              <Lock size={15} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              Day Closing Reconciliation
            </h3>
            <div className="form-grid">
              <label>
                Counted cash in drawer
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={countedCash}
                  onChange={(e) => setCountedCash(e.target.value)}
                  placeholder={String(openShift.expectedCash)}
                  required
                />
              </label>
              <label>
                Closing notes
                <input value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} placeholder="Optional handover note" />
              </label>
            </div>
            <button type="submit" className="btn-dark" disabled={busy}>
              {busy ? 'Closing…' : 'Close Shift & Save Day Closing'}
            </button>
          </form>
        </div>
      ) : (
        <form className="card" onSubmit={(e) => void handleOpen(e)}>
          <h2>Open New Shift</h2>
          <div className="form-grid mt">
            <label>
              Opening cash float
              <input
                type="number"
                step="0.01"
                min={0}
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                required
              />
            </label>
            <label>
              Shift note (optional)
              <input value={openNotes} onChange={(e) => setOpenNotes(e.target.value)} placeholder="Morning / Evening counter" />
            </label>
          </div>
          <button type="submit" className="btn-dark mt" disabled={busy}>
            {busy ? 'Opening…' : 'Open Shift'}
          </button>
        </form>
      )}

      <div className="card">
        <h2>Shift &amp; Day Closing History</h2>
        {loading ? (
          <div className="empty mt">Loading shifts…</div>
        ) : !shifts.length ? (
          <div className="empty mt">No shifts recorded for this branch yet.</div>
        ) : (
          <div className="table-wrap mt">
            <table>
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Opened</th>
                  <th>Opening</th>
                  <th>Cash Sales</th>
                  <th>Returns</th>
                  <th>Expected</th>
                  <th>Counted</th>
                  <th>Variance</th>
                </tr>
              </thead>
              <tbody>
                {shifts.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <span className={s.status === 'open' ? 'erp-badge erp-badge-green' : 'erp-badge erp-badge-slate'}>
                        {s.status}
                      </span>
                    </td>
                    <td>{formatWhen(s.openedAt)}</td>
                    <td>{money(s.openingCash)}</td>
                    <td>{money(s.cashSales)}</td>
                    <td>{money(s.refundsTotal)}</td>
                    <td><strong>{money(s.expectedCash)}</strong></td>
                    <td>{s.countedCash != null ? money(s.countedCash) : '—'}</td>
                    <td>{s.variance != null ? money(s.variance) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
