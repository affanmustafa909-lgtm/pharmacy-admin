import { useCallback, useEffect, useMemo, useState } from 'react'
import { Modal } from '../components/Modal'
import { useDashboard } from '../context/DashboardContext'
import { money } from '../lib/format'
import { apiFetch } from '../services/http'

type EarningStatus = 'pending' | 'approved' | 'rejected'
type Filter = EarningStatus | 'all'

interface Earning {
  id: string
  orderNumber: string
  riderId: string
  riderName: string
  deliveryFee: number
  commission: number
  status: EarningStatus
  settleDate: string
  decisionNote: string
  createdAt: string
}

interface DailyRow {
  settleDate: string
  riderId: string
  riderName: string
  deliveries: number
  pending: number
  approved: number
  rejected: number
}

interface PayoutsResponse {
  earnings: Earning[]
  daily: DailyRow[]
  totals: { pending: number; approved: number; rejected: number }
}

interface CommissionConfig {
  riderSharePercent: number
  riderFlatBonus: number
}

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'pending', label: 'Pending' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'all', label: 'All' },
]

function errText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

function whenText(value: string) {
  return new Date(value).toLocaleString()
}

export function PayoutsPage() {
  const { notify } = useDashboard()
  const [filter, setFilter] = useState<Filter>('pending')
  const [data, setData] = useState<PayoutsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)

  const [config, setConfig] = useState<CommissionConfig>({ riderSharePercent: 80, riderFlatBonus: 0 })
  const [share, setShare] = useState('80')
  const [bonus, setBonus] = useState('0')
  const [savingConfig, setSavingConfig] = useState(false)

  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectIds, setRejectIds] = useState<string[]>([])
  const [rejectReason, setRejectReason] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const query = filter === 'all' ? '' : `?status=${filter}`
      const payload = (await apiFetch(`/admin/payouts${query}`)) as PayoutsResponse
      setData(payload)
      setSelected(new Set())
    } catch (err) {
      setError(errText(err, 'Could not load payouts'))
    } finally {
      setLoading(false)
    }
  }, [filter])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    async function loadConfig() {
      try {
        const payload = (await apiFetch('/admin/operations/config')) as { config: CommissionConfig }
        setConfig(payload.config)
        setShare(String(payload.config.riderSharePercent))
        setBonus(String(payload.config.riderFlatBonus))
      } catch (err) {
        notify(errText(err, 'Could not load commission settings'))
      }
    }
    void loadConfig()
    // notify is stable enough for a one-time load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const earnings = data?.earnings ?? []
  const daily = data?.daily ?? []
  const pendingIds = useMemo(
    () => earnings.filter((row) => row.status === 'pending').map((row) => row.id),
    [earnings],
  )
  const selectedPending = useMemo(
    () => pendingIds.filter((id) => selected.has(id)),
    [pendingIds, selected],
  )
  const allPendingSelected = pendingIds.length > 0 && selectedPending.length === pendingIds.length

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll() {
    setSelected(allPendingSelected ? new Set() : new Set(pendingIds))
  }

  async function decide(ids: string[], decision: 'approved' | 'rejected', note = '') {
    if (!ids.length) return
    setBusy(true)
    try {
      const result = (await apiFetch('/admin/payouts/decision', {
        method: 'POST',
        body: JSON.stringify({ ids, decision, note }),
      })) as { updated: number }
      notify(`${result.updated} earning${result.updated === 1 ? '' : 's'} ${decision}`)
      await load()
    } catch (err) {
      notify(errText(err, 'Could not save the decision'))
    } finally {
      setBusy(false)
    }
  }

  function approveDay(row: DailyRow) {
    const ids = earnings
      .filter((item) => item.status === 'pending' && item.riderId === row.riderId && item.settleDate === row.settleDate)
      .map((item) => item.id)
    void decide(ids, 'approved')
  }

  function openReject(ids: string[]) {
    setRejectIds(ids)
    setRejectReason('')
    setRejectOpen(true)
  }

  async function confirmReject() {
    if (!rejectReason.trim()) {
      notify('Add a short reason before rejecting')
      return
    }
    setRejectOpen(false)
    await decide(rejectIds, 'rejected', rejectReason.trim())
  }

  async function saveConfig() {
    const riderSharePercent = Number(share)
    const riderFlatBonus = Number(bonus)
    if (!Number.isFinite(riderSharePercent) || riderSharePercent < 0 || riderSharePercent > 100) {
      notify('Rider share must be between 0 and 100')
      return
    }
    if (!Number.isFinite(riderFlatBonus) || riderFlatBonus < 0) {
      notify('Flat bonus cannot be negative')
      return
    }
    setSavingConfig(true)
    try {
      const payload = (await apiFetch('/admin/operations/config', {
        method: 'PUT',
        body: JSON.stringify({ riderSharePercent, riderFlatBonus }),
      })) as { config: CommissionConfig }
      setConfig(payload.config)
      notify('Commission settings saved. They apply to new deliveries.')
    } catch (err) {
      notify(errText(err, 'Could not save commission settings'))
    } finally {
      setSavingConfig(false)
    }
  }

  const totals = data?.totals ?? { pending: 0, approved: 0, rejected: 0 }
  const configChanged =
    Number(share) !== config.riderSharePercent || Number(bonus) !== config.riderFlatBonus

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Rider Payouts</h1>
          <p className="sub">
            Commission earned per delivery, daily settlement, and approval of rider earnings.
          </p>
        </div>
        <button className="btn-soft" type="button" disabled={loading} onClick={() => void load()}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      <section className="report-grid">
        <article className="card">
          <p className="card-label">Pending approval</p>
          <h2>{money(totals.pending)}</h2>
        </article>
        <article className="card">
          <p className="card-label">Approved</p>
          <h2>{money(totals.approved)}</h2>
        </article>
        <article className="card">
          <p className="card-label">Rejected</p>
          <h2>{money(totals.rejected)}</h2>
        </article>
      </section>

      <article className="card mt">
        <div className="block-head">
          <h2>Commission settings</h2>
        </div>
        <p className="sub">
          A rider earns the share of the delivery fee below, plus the flat bonus, for every delivered order.
          Only an admin can change these values.
        </p>
        <div className="inline-actions mt">
          <label className="field">Rider share of delivery fee (%)
            <input
              type="number"
              min={0}
              max={100}
              step="1"
              value={share}
              onChange={(event) => setShare(event.target.value)}
            />
          </label>
          <label className="field">Flat bonus per delivery ($)
            <input
              type="number"
              min={0}
              step="0.5"
              value={bonus}
              onChange={(event) => setBonus(event.target.value)}
            />
          </label>
          <button
            className="btn-dark"
            type="button"
            disabled={savingConfig || !configChanged}
            onClick={() => void saveConfig()}
          >
            {savingConfig ? 'Saving…' : 'Save'}
          </button>
        </div>
      </article>

      <article className="card mt">
        <div className="block-head">
          <h2>Earnings</h2>
          <div className="inline-actions">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                className={filter === item.id ? 'chip is-on' : 'chip'}
                type="button"
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        {error ? <p className="sub mt">{error}</p> : null}
      </article>

      <article className="card mt">
        <h2>Daily settlement</h2>
        {loading && !data ? (
          <div className="empty">Loading…</div>
        ) : daily.length === 0 ? (
          <div className="empty">No earnings for this filter yet. They appear after riders complete deliveries.</div>
        ) : (
          <div className="table-wrap table-static">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Rider</th>
                  <th>Deliveries</th>
                  <th>Pending</th>
                  <th>Approved</th>
                  <th>Rejected</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {daily.map((row) => (
                  <tr key={`${row.settleDate}-${row.riderId}`}>
                    <td>{row.settleDate}</td>
                    <td>{row.riderName}</td>
                    <td>{row.deliveries}</td>
                    <td>{money(row.pending)}</td>
                    <td>{money(row.approved)}</td>
                    <td>{money(row.rejected)}</td>
                    <td>
                      {row.pending > 0 ? (
                        <button
                          className="btn-soft"
                          type="button"
                          disabled={busy}
                          onClick={() => approveDay(row)}
                        >
                          Approve day
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>

      <article className="card mt">
        <div className="block-head">
          <h2>Deliveries</h2>
          <div className="inline-actions">
            <button
              className="btn-dark"
              type="button"
              disabled={busy || selectedPending.length === 0}
              onClick={() => void decide(selectedPending, 'approved')}
            >
              Approve selected ({selectedPending.length})
            </button>
            <button
              className="btn-soft"
              type="button"
              disabled={busy || selectedPending.length === 0}
              onClick={() => openReject(selectedPending)}
            >
              Reject selected
            </button>
          </div>
        </div>
        {earnings.length === 0 ? (
          <div className="empty">{loading ? 'Loading…' : 'No deliveries to show.'}</div>
        ) : (
          <div className="table-wrap table-static">
            <table>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all pending"
                      checked={allPendingSelected}
                      disabled={pendingIds.length === 0}
                      onChange={toggleAll}
                    />
                  </th>
                  <th>When</th>
                  <th>Order</th>
                  <th>Rider</th>
                  <th>Delivery fee</th>
                  <th>Commission</th>
                  <th>Status</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {earnings.map((row) => (
                  <tr key={row.id}>
                    <td>
                      {row.status === 'pending' ? (
                        <input
                          type="checkbox"
                          aria-label={`Select ${row.orderNumber}`}
                          checked={selected.has(row.id)}
                          onChange={() => toggle(row.id)}
                        />
                      ) : null}
                    </td>
                    <td>{whenText(row.createdAt)}</td>
                    <td>{row.orderNumber}</td>
                    <td>{row.riderName}</td>
                    <td>{money(row.deliveryFee)}</td>
                    <td>{money(row.commission)}</td>
                    <td>
                      <span className={row.status === 'approved' ? 'tag on' : 'tag off'}>{row.status}</span>
                    </td>
                    <td>{row.decisionNote || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>

      <Modal
        open={rejectOpen}
        title="Reject earnings"
        subtitle={`${rejectIds.length} earning${rejectIds.length === 1 ? '' : 's'} will be rejected. The rider sees the reason.`}
        onClose={() => setRejectOpen(false)}
      >
        <label className="field">Reason
          <input
            value={rejectReason}
            maxLength={240}
            onChange={(event) => setRejectReason(event.target.value)}
            placeholder="For example: delivery was not completed"
          />
        </label>
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={() => setRejectOpen(false)}>Cancel</button>
          <button className="btn-dark" type="button" onClick={() => void confirmReject()}>Reject</button>
        </div>
      </Modal>
    </>
  )
}
