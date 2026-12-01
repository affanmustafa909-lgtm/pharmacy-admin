import { useEffect, useRef, useState } from 'react'
import { API_BASE } from '../services/http'

/* Customer web parity: Addresses, Favorites, Reminders, Track order.
 * Ye sab wahi backend routes use karte hain jo mobile app use karti hai. */

const TOKEN_KEY = 'hera-customer-token'
const card = { background: 'white', padding: 20, marginBottom: 15, borderRadius: 12 } as const
const btn = { padding: '8px 14px', borderRadius: 8, border: 'none', cursor: 'pointer' } as const
const green = { ...btn, background: '#1f7a4d', color: 'white' } as const
const input = { padding: 10, borderRadius: 8, border: '1px solid #cfd6d1', width: '100%', boxSizing: 'border-box', margin: '4px 0 10px' } as const

async function webFetch(path: string, init: RequestInit = {}) {
  const token = sessionStorage.getItem(TOKEN_KEY)
  if (!token) {
    window.location.href = '/customer-login'
    throw new Error('Sign in required')
  }
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  })
  if (response.status === 401) {
    sessionStorage.removeItem(TOKEN_KEY)
    window.location.href = '/customer-login'
    throw new Error('Sign in required')
  }
  if (response.status === 204) return {}
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error((data as { message?: string }).message || 'Request failed')
  return data
}

function errText(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong'
}

/* ---------------- Addresses ---------------- */

interface AddressRow { id: string; label: string; line: string; isDefault: boolean }

export function AddressesSection() {
  const [list, setList] = useState<AddressRow[]>([])
  const [label, setLabel] = useState('Home')
  const [line, setLine] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  async function load() {
    try {
      const data = (await webFetch('/addresses/mine')) as { addresses: AddressRow[] }
      setList(data.addresses ?? [])
    } catch (e) {
      setErr(errText(e))
    }
  }
  useEffect(() => {
    void load()
  }, [])

  async function add() {
    setMsg('')
    setErr('')
    if (!label.trim() || !line.trim()) {
      setErr('Enter a label (Home/Work) and the full address')
      return
    }
    try {
      await webFetch('/addresses', { method: 'POST', body: JSON.stringify({ label: label.trim(), line: line.trim() }) })
      setLine('')
      setMsg('Address saved')
      await load()
    } catch (e) {
      setErr(errText(e))
    }
  }

  async function makeDefault(id: string) {
    try {
      await webFetch(`/addresses/${id}`, { method: 'PATCH', body: JSON.stringify({ isDefault: true }) })
      await load()
    } catch (e) {
      setErr(errText(e))
    }
  }

  async function remove(id: string) {
    if (!window.confirm('Delete this address?')) return
    try {
      await webFetch(`/addresses/${id}`, { method: 'DELETE' })
      await load()
    } catch (e) {
      setErr(errText(e))
    }
  }

  return (
    <section>
      <article style={card}>
        <h3 style={{ marginTop: 0 }}>Add address</h3>
        <label>Label
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Home, Work…" style={input} />
        </label>
        <label>Full address
          <input value={line} onChange={(e) => setLine(e.target.value)} placeholder="House, street, area, city" style={input} />
        </label>
        <button onClick={() => void add()} style={green}>Save address</button>
        {msg && <p style={{ color: '#1f7a4d' }}>{msg}</p>}
        {err && <p style={{ color: 'red' }}>{err}</p>}
      </article>
      {list.length === 0 && <p>No saved addresses yet.</p>}
      {list.map((item) => (
        <article key={item.id} style={card}>
          <h3 style={{ margin: 0 }}>{item.label}{item.isDefault ? ' · Default' : ''}</h3>
          <p style={{ margin: '6px 0 10px' }}>{item.line}</p>
          <div style={{ display: 'flex', gap: 8 }}>
            {!item.isDefault && <button onClick={() => void makeDefault(item.id)} style={btn}>Make default</button>}
            <button onClick={() => void remove(item.id)} style={btn}>Delete</button>
          </div>
        </article>
      ))}
    </section>
  )
}

/** Checkout par saved address chunne ke liye. Default address khud bhar jata hai. */
export function SavedAddressPicker({ current, onPick }: { current: string; onPick: (line: string) => void }) {
  const [list, setList] = useState<AddressRow[]>([])
  useEffect(() => {
    webFetch('/addresses/mine')
      .then((data) => {
        const rows = (data as { addresses: AddressRow[] }).addresses ?? []
        setList(rows)
        const def = rows.find((row) => row.isDefault)
        if (def && !current) onPick(def.line)
      })
      .catch(() => setList([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (list.length === 0) return null
  return (
    <select
      value=""
      onChange={(e) => {
        const found = list.find((row) => row.id === e.target.value)
        if (found) onPick(found.line)
      }}
      style={{ padding: 10, width: '100%', margin: '8px 0 0' }}
    >
      <option value="">Use a saved address…</option>
      {list.map((row) => (
        <option key={row.id} value={row.id}>{row.label}: {row.line}</option>
      ))}
    </select>
  )
}

/* ---------------- Favorites ---------------- */

export interface FavoriteItem {
  productId: string
  storeId: string
  storeName: string
  name: string
  brand: string
  strength: string
  unitLabel: string
  price: number
  stock: number
  rxRequired: boolean
}

export async function loadFavoriteIds(): Promise<string[]> {
  const data = (await webFetch('/favorites/mine')) as { favorites: FavoriteItem[] }
  return (data.favorites ?? []).map((item) => item.productId)
}

export async function setFavorite(productId: string, on: boolean) {
  if (on) await webFetch('/favorites', { method: 'POST', body: JSON.stringify({ productId }) })
  else await webFetch(`/favorites/${encodeURIComponent(productId)}`, { method: 'DELETE' })
}

export function FavoritesSection({ onAdd, onChanged }: { onAdd: (item: FavoriteItem) => void; onChanged: () => void }) {
  const [list, setList] = useState<FavoriteItem[]>([])
  const [err, setErr] = useState('')

  async function load() {
    try {
      const data = (await webFetch('/favorites/mine')) as { favorites: FavoriteItem[] }
      setList(data.favorites ?? [])
    } catch (e) {
      setErr(errText(e))
    }
  }
  useEffect(() => {
    void load()
  }, [])

  return (
    <section>
      {err && <p style={{ color: 'red' }}>{err}</p>}
      {list.length === 0 && <p>No favorites yet. Tap the heart on a medicine to save it here.</p>}
      {list.map((item) => (
        <article key={item.productId} style={{ ...card, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>{item.name} {item.strength}</h3>
            <p style={{ margin: '4px 0' }}>{[item.brand, item.storeName].filter(Boolean).join(' • ')}</p>
            <p style={{ margin: '4px 0' }}>
              ${Number(item.price).toFixed(2)}{item.unitLabel ? ` / ${item.unitLabel}` : ''}
              {item.rxRequired ? ' • Prescription required' : ''}
              {item.stock <= 0 ? ' • Out of stock' : ''}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => onAdd(item)} disabled={item.stock <= 0} style={green}>Add to cart</button>
            <button
              onClick={() => {
                void setFavorite(item.productId, false).then(async () => {
                  await load()
                  onChanged()
                })
              }}
              style={btn}
            >
              Remove
            </button>
          </div>
        </article>
      ))}
    </section>
  )
}

/* ---------------- Reminders ---------------- */

interface ReminderRow {
  id: string
  medicine: string
  time: string
  frequency: string
  enabled: boolean
  snoozedUntil: string | null
}

export function RemindersSection() {
  const [list, setList] = useState<ReminderRow[]>([])
  const [medicine, setMedicine] = useState('')
  const [time, setTime] = useState('08:00 AM')
  const [frequency, setFrequency] = useState('Daily')
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')

  async function load() {
    try {
      const data = (await webFetch('/reminders/mine')) as { reminders: ReminderRow[] }
      setList(data.reminders ?? [])
    } catch (e) {
      setErr(errText(e))
    }
  }
  useEffect(() => {
    void load()
  }, [])

  async function add() {
    setErr('')
    setMsg('')
    if (!medicine.trim()) {
      setErr('Enter the medicine name')
      return
    }
    try {
      await webFetch('/reminders', { method: 'POST', body: JSON.stringify({ medicine: medicine.trim(), time, frequency }) })
      setMedicine('')
      setMsg('Reminder saved')
      await load()
    } catch (e) {
      setErr(errText(e))
    }
  }

  async function act(path: string, init: RequestInit) {
    try {
      await webFetch(path, init)
      await load()
    } catch (e) {
      setErr(errText(e))
    }
  }

  return (
    <section>
      <EnableBrowserAlerts />
      <article style={card}>
        <h3 style={{ marginTop: 0 }}>New medicine reminder</h3>
        <label>Medicine
          <input value={medicine} onChange={(e) => setMedicine(e.target.value)} placeholder="e.g. Vitamin C" style={input} />
        </label>
        <label>Time
          <input value={time} onChange={(e) => setTime(e.target.value)} placeholder="08:00 AM" style={input} />
        </label>
        <label>How often
          <select value={frequency} onChange={(e) => setFrequency(e.target.value)} style={input}>
            <option>Daily</option>
            <option>Twice a day</option>
            <option>Three times a day</option>
            <option>Weekly</option>
          </select>
        </label>
        <button onClick={() => void add()} style={green}>Save reminder</button>
        {msg && <p style={{ color: '#1f7a4d' }}>{msg}</p>}
        {err && <p style={{ color: 'red' }}>{err}</p>}
      </article>
      {list.length === 0 && <p>No reminders yet.</p>}
      {list.map((item) => (
        <article key={item.id} style={{ ...card, opacity: item.enabled ? 1 : 0.6 }}>
          <h3 style={{ margin: 0 }}>{item.medicine}</h3>
          <p style={{ margin: '6px 0' }}>{item.time} · {item.frequency} · {item.enabled ? 'On' : 'Off'}</p>
          {item.snoozedUntil && <p style={{ margin: '4px 0', color: '#8a6d00' }}>Snoozed until {new Date(item.snoozedUntil).toLocaleString()}</p>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={() => void act(`/reminders/${item.id}/toggle`, { method: 'POST' })} style={btn}>{item.enabled ? 'Turn off' : 'Turn on'}</button>
            <button onClick={() => void act(`/reminders/${item.id}/snooze`, { method: 'POST', body: JSON.stringify({ hours: 4 }) })} style={btn}>Snooze 4h</button>
            <button
              onClick={() => {
                if (window.confirm('Delete this reminder?')) void act(`/reminders/${item.id}`, { method: 'DELETE' })
              }}
              style={btn}
            >
              Delete
            </button>
          </div>
        </article>
      ))}
    </section>
  )
}

/* ---------------- Track order ---------------- */

interface TrackDetail {
  id: string
  status: string
  total: number
  deliveryType: string
  paymentLabel: string
  addressLine: string
  storeName: string
  storeAddress: string
  storePhone?: string
  openUntil: string
  createdAt: string
  steps: { id: string; title: string; completed: boolean }[]
  items: { name: string; quantity: number; lineTotal: number }[]
}

export function TrackOrder({ number, onClose }: { number: string; onClose: () => void }) {
  const [detail, setDetail] = useState<TrackDetail | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    let live = true
    const pull = () =>
      webFetch(`/orders/${encodeURIComponent(number)}`)
        .then((data) => {
          if (live) setDetail(data as TrackDetail)
        })
        .catch((e) => {
          if (live) setErr(errText(e))
        })
    void pull()
    const timer = window.setInterval(pull, 15000)
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [number])

  const cancelled = detail?.status === 'cancelled'
  return (
    <article style={{ ...card, border: '2px solid #1f7a4d' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0 }}>Track order #{number}</h3>
        <button onClick={onClose} style={btn}>Close</button>
      </div>
      {err && <p style={{ color: 'red' }}>{err}</p>}
      {!detail && !err && <p>Loading…</p>}
      {detail && (
        <>
          {cancelled ? (
            <p style={{ color: '#b00020', fontWeight: 700 }}>This order was cancelled.</p>
          ) : (
            <ol style={{ listStyle: 'none', padding: 0, margin: '14px 0' }}>
              {detail.steps.map((step) => (
                <li key={step.id} style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '8px 0', opacity: step.completed ? 1 : 0.45 }}>
                  <span style={{ width: 22, height: 22, borderRadius: '50%', background: step.completed ? '#1f7a4d' : '#cfd6d1', color: 'white', textAlign: 'center', fontSize: 14, lineHeight: '22px' }}>
                    {step.completed ? '✓' : ''}
                  </span>
                  <span style={{ fontWeight: step.completed ? 700 : 400 }}>{step.title}</span>
                </li>
              ))}
            </ol>
          )}
          <p style={{ margin: '4px 0' }}>Store: {detail.storeName}{detail.storePhone ? ` · ${detail.storePhone}` : ''}</p>
          {detail.deliveryType === 'pickup' ? (
            <p style={{ margin: '4px 0' }}>Pickup from: {detail.storeAddress} (open until {detail.openUntil})</p>
          ) : (
            <p style={{ margin: '4px 0' }}>Delivering to: {detail.addressLine || '—'}</p>
          )}
          <p style={{ margin: '4px 0' }}>Items: {detail.items.map((item) => `${item.name} × ${item.quantity}`).join(', ')}</p>
          <p style={{ margin: '4px 0' }}><strong>Total: ${Number(detail.total).toFixed(2)}</strong> · {detail.paymentLabel}</p>
          <p style={{ margin: '4px 0', opacity: 0.6 }}>Updates automatically every 15 seconds.</p>
        </>
      )}
    </article>
  )
}

/* ---------------- Reminder alerts (web) ---------------- */

function minutesOf(time: string): number | null {
  const match = /(\d{1,2}):(\d{2})\s*(am|pm)?/i.exec(time)
  if (!match) return null
  let hour = Number(match[1])
  const minute = Number(match[2])
  const mer = match[3]?.toLowerCase()
  if (mer === 'pm' && hour < 12) hour += 12
  if (mer === 'am' && hour === 12) hour = 0
  if (hour > 23 || minute > 59) return null
  return hour * 60 + minute
}

interface Alert { key: string; id: string; medicine: string; time: string }

/** Customer page khula ho to reminder ka time aane par box dikhata hai aur browser notification deta hai. */
export function ReminderWatcher() {
  const [alerts, setAlerts] = useState<Alert[]>([])
  const fired = useRef<Set<string>>(new Set())

  useEffect(() => {
    let live = true
    const timers: number[] = []

    function show(alert: Alert) {
      setAlerts((prev) => (prev.some((item) => item.key === alert.key) ? prev : [...prev, alert]))
      try {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('Medicine reminder', { body: `Time to take ${alert.medicine} (${alert.time})` })
        }
      } catch {
        /* browser notification not available */
      }
    }

    async function check() {
      try {
        const data = (await webFetch('/reminders/mine')) as { reminders: ReminderRow[] }
        if (!live) return
        const now = new Date()
        const nowMin = now.getHours() * 60 + now.getMinutes()
        const day = now.toDateString()
        for (const item of data.reminders ?? []) {
          const base = { id: item.id, medicine: item.medicine, time: item.time }
          const at = minutesOf(item.time)
          if (item.enabled && at !== null && nowMin - at >= 0 && nowMin - at <= 2) {
            const key = `${item.id}:${day}:${at}`
            if (!fired.current.has(key)) {
              fired.current.add(key)
              show({ ...base, key })
            }
          }
          if (item.snoozedUntil && new Date(item.snoozedUntil).getTime() <= now.getTime()) {
            const key = `${item.id}:snooze:${item.snoozedUntil}`
            if (!fired.current.has(key)) {
              fired.current.add(key)
              show({ ...base, key })
            }
          }
        }
      } catch {
        /* ignore, will retry */
      }
    }

    void check()
    const timer = window.setInterval(check, 20000)
    return () => {
      live = false
      window.clearInterval(timer)
      timers.forEach((t) => window.clearTimeout(t))
    }
  }, [])

  function dismiss(key: string) {
    setAlerts((prev) => prev.filter((item) => item.key !== key))
  }

  function snooze(alert: Alert) {
    dismiss(alert.key)
    window.setTimeout(() => {
      setAlerts((prev) => [...prev, { ...alert, key: `${alert.key}:again:${Date.now()}` }])
      try {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('Medicine reminder', { body: `Snooze over: take ${alert.medicine}` })
        }
      } catch {
        /* ignore */
      }
    }, 5 * 60 * 1000)
  }

  if (alerts.length === 0) return null
  return (
    <div style={{ position: 'fixed', top: 12, right: 12, zIndex: 50, display: 'grid', gap: 10, maxWidth: 320 }}>
      {alerts.map((alert) => (
        <div key={alert.key} style={{ background: '#fff4e0', border: '2px solid #e0a000', borderRadius: 12, padding: 14, boxShadow: '0 4px 14px rgba(0,0,0,0.15)' }}>
          <strong>Medicine reminder</strong>
          <p style={{ margin: '6px 0 10px' }}>Time to take <b>{alert.medicine}</b> ({alert.time})</p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => dismiss(alert.key)} style={green}>Done</button>
            <button onClick={() => snooze(alert)} style={btn}>Snooze 5 min</button>
          </div>
        </div>
      ))}
    </div>
  )
}

/** Browser notification ki ijazat maangne ke liye (Reminders tab mein dikhta hai). */
export function EnableBrowserAlerts() {
  const [perm, setPerm] = useState<string>(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)
  if (perm === 'unsupported' || perm === 'granted') return null
  return (
    <p>
      <button
        onClick={() => {
          void Notification.requestPermission().then(setPerm)
        }}
        style={btn}
      >
        Allow browser alerts for reminders
      </button>
      {perm === 'denied' ? ' Alerts are blocked in your browser settings. The box on the page will still show.' : ''}
    </p>
  )
}
