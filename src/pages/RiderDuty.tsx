import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { apiFetch } from '../services/http'
import { useDashboard } from '../context/DashboardContext'

type ScheduleRow = {
  id: string
  riderId: string
  riderName: string
  startsAt: string
  endsAt: string
  notes: string
  status: string
  online: boolean
  onBreak: boolean
}

type ActivePayload = {
  activeShifts: Array<{
    id: string
    riderId: string
    riderName: string
    status: string
    startedAt: string
    totalBreakMs: number
    online: boolean
    onBreak: boolean
  }>
  riders: Array<{
    id: string
    name: string
    phone: string
    online: boolean
    onBreak: boolean
    lastLat: number | null
    lastLng: number | null
    lastLocationAt: string | null
  }>
}

type HistoryRow = {
  id: string
  riderId: string
  riderName: string
  status: string
  startedAt: string
  endedAt: string | null
  totalBreakMs: number
  workedMs: number
}

function minutes(ms: number) {
  return `${Math.round(ms / 60000)} min`
}

export function RiderDutyPage() {
  const { activeStoreId, snapshot } = useDashboard()
  const pharmacies = snapshot?.pharmacies || []
  const storeId = activeStoreId || pharmacies[0]?.id || ''
  const [tab, setTab] = useState<'active' | 'schedule' | 'history' | 'route'>('active')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [active, setActive] = useState<ActivePayload | null>(null)
  const [schedules, setSchedules] = useState<ScheduleRow[]>([])
  const [history, setHistory] = useState<HistoryRow[]>([])
  const [routeRiderId, setRouteRiderId] = useState('')
  const [routeProgress, setRouteProgress] = useState<{
    rider: { name: string; online: boolean; onBreak: boolean; lastLat: number | null; lastLng: number | null }
    stops: Array<{ orderNumber: string; status: string; addressLine: string; lat: number | null; lng: number | null; hasCoords: boolean }>
  } | null>(null)

  const [form, setForm] = useState({
    riderId: '',
    startsAt: '',
    endsAt: '',
    notes: '',
  })

  const riders = useMemo(() => active?.riders || [], [active])

  const refresh = useCallback(async () => {
    if (!storeId) return
    setBusy(true)
    setError('')
    try {
      const [a, s, h] = await Promise.all([
        apiFetch(`/admin/rider-duty/active?storeId=${encodeURIComponent(storeId)}`) as Promise<ActivePayload>,
        apiFetch(`/admin/rider-duty/schedules?storeId=${encodeURIComponent(storeId)}`) as Promise<{ schedules: ScheduleRow[] }>,
        apiFetch(`/admin/rider-duty/history?storeId=${encodeURIComponent(storeId)}`) as Promise<{ shifts: HistoryRow[] }>,
      ])
      setActive(a)
      setSchedules(s.schedules || [])
      setHistory(h.shifts || [])
      if (!form.riderId && a.riders[0]?.id) {
        setForm((prev) => ({ ...prev, riderId: a.riders[0]!.id }))
      }
      if (!routeRiderId && a.riders[0]?.id) setRouteRiderId(a.riders[0].id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load rider duty data')
    } finally {
      setBusy(false)
    }
  }, [storeId, form.riderId, routeRiderId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  async function createSchedule(e: FormEvent) {
    e.preventDefault()
    if (!storeId) return
    setBusy(true)
    setError('')
    try {
      await apiFetch('/admin/rider-duty/schedules', {
        method: 'POST',
        body: JSON.stringify({
          storeId,
          riderId: form.riderId,
          startsAt: new Date(form.startsAt).toISOString(),
          endsAt: new Date(form.endsAt).toISOString(),
          notes: form.notes,
        }),
      })
      setForm((prev) => ({ ...prev, startsAt: '', endsAt: '', notes: '' }))
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create schedule')
    } finally {
      setBusy(false)
    }
  }

  async function cancelSchedule(id: string) {
    setBusy(true)
    try {
      await apiFetch(`/admin/rider-duty/schedules/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'cancelled' }),
      })
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel schedule')
    } finally {
      setBusy(false)
    }
  }

  async function loadRoute() {
    if (!storeId || !routeRiderId) return
    setBusy(true)
    setError('')
    try {
      const payload = (await apiFetch(
        `/admin/rider-duty/route-progress?storeId=${encodeURIComponent(storeId)}&riderId=${encodeURIComponent(routeRiderId)}`,
      )) as typeof routeProgress
      setRouteProgress(payload)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load route progress')
    } finally {
      setBusy(false)
    }
  }

  if (!storeId) {
    return (
      <section className="panel">
        <h1>Rider duty shifts</h1>
        <p className="sub">Select a pharmacy store first.</p>
      </section>
    )
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h1>Rider duty shifts</h1>
          <p className="sub">Schedules, active shifts, breaks, and delivery route progress (separate from POS cash shifts).</p>
        </div>
        <button type="button" className="ghost-btn" disabled={busy} onClick={() => void refresh()}>
          Refresh
        </button>
      </div>

      {error ? <p className="error-text">{error}</p> : null}

      <div className="chip-row" style={{ marginBottom: 16 }}>
        {([
          ['active', 'Active / online'],
          ['schedule', 'Schedules'],
          ['history', 'History'],
          ['route', 'Route progress'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={tab === id ? 'chip active' : 'chip'}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'active' ? (
        <div className="grid-2">
          <div className="card-block">
            <h2>Active shifts</h2>
            {(active?.activeShifts || []).length === 0 ? (
              <p className="muted">No riders currently on duty.</p>
            ) : (
              <ul className="clean-list">
                {active?.activeShifts.map((s) => (
                  <li key={s.id}>
                    <strong>{s.riderName}</strong> · {s.status}
                    <div className="muted">
                      Started {new Date(s.startedAt).toLocaleString()} · break {minutes(s.totalBreakMs)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="card-block">
            <h2>Online / offline</h2>
            <ul className="clean-list">
              {(active?.riders || []).map((r) => (
                <li key={r.id}>
                  <strong>{r.name}</strong> · {r.online ? (r.onBreak ? 'break' : 'online') : 'offline'}
                  <div className="muted">
                    {r.lastLocationAt
                      ? `GPS ${new Date(r.lastLocationAt).toLocaleTimeString()}${r.lastLat != null ? ` · ${r.lastLat.toFixed(4)}, ${r.lastLng?.toFixed(4)}` : ''}`
                      : 'No GPS ping'}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {tab === 'schedule' ? (
        <div className="grid-2">
          <form className="card-block" onSubmit={(e) => void createSchedule(e)}>
            <h2>Assign schedule</h2>
            <label>
              Rider
              <select
                value={form.riderId}
                onChange={(e) => setForm((prev) => ({ ...prev, riderId: e.target.value }))}
                required
              >
                {riders.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Starts
              <input
                type="datetime-local"
                value={form.startsAt}
                onChange={(e) => setForm((prev) => ({ ...prev, startsAt: e.target.value }))}
                required
              />
            </label>
            <label>
              Ends
              <input
                type="datetime-local"
                value={form.endsAt}
                onChange={(e) => setForm((prev) => ({ ...prev, endsAt: e.target.value }))}
                required
              />
            </label>
            <label>
              Notes
              <input
                value={form.notes}
                onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                maxLength={240}
              />
            </label>
            <button type="submit" className="primary-btn" disabled={busy}>
              Save schedule
            </button>
          </form>
          <div className="card-block">
            <h2>Schedules</h2>
            <ul className="clean-list">
              {schedules.map((s) => (
                <li key={s.id}>
                  <strong>{s.riderName}</strong> · {s.status}
                  <div className="muted">
                    {new Date(s.startsAt).toLocaleString()} → {new Date(s.endsAt).toLocaleString()}
                  </div>
                  {s.notes ? <div className="muted">{s.notes}</div> : null}
                  {s.status === 'scheduled' ? (
                    <button type="button" className="ghost-btn" onClick={() => void cancelSchedule(s.id)}>
                      Cancel
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {tab === 'history' ? (
        <div className="card-block">
          <h2>Shift history</h2>
          <table className="data-table">
            <thead>
              <tr>
                <th>Rider</th>
                <th>Started</th>
                <th>Ended</th>
                <th>Worked</th>
                <th>Break</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td>{h.riderName}</td>
                  <td>{new Date(h.startedAt).toLocaleString()}</td>
                  <td>{h.endedAt ? new Date(h.endedAt).toLocaleString() : '—'}</td>
                  <td>{minutes(h.workedMs)}</td>
                  <td>{minutes(h.totalBreakMs)}</td>
                  <td>{h.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'route' ? (
        <div className="card-block">
          <h2>Route progress</h2>
          <div className="inline-fields">
            <select value={routeRiderId} onChange={(e) => setRouteRiderId(e.target.value)}>
              {riders.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <button type="button" className="primary-btn" disabled={busy} onClick={() => void loadRoute()}>
              Load stops
            </button>
          </div>
          {routeProgress ? (
            <>
              <p className="muted">
                {routeProgress.rider.name} · {routeProgress.rider.online ? (routeProgress.rider.onBreak ? 'break' : 'online') : 'offline'}
                {routeProgress.rider.lastLat != null
                  ? ` · GPS ${routeProgress.rider.lastLat.toFixed(4)}, ${routeProgress.rider.lastLng?.toFixed(4)}`
                  : ''}
              </p>
              <ul className="clean-list">
                {routeProgress.stops.map((s) => (
                  <li key={s.orderNumber}>
                    <strong>{s.orderNumber}</strong> · {s.status}
                    <div className="muted">
                      {s.addressLine || 'No address'}
                      {s.hasCoords ? ` · ${s.lat?.toFixed(4)}, ${s.lng?.toFixed(4)}` : ' · missing coords'}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
