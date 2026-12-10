import { useEffect, useMemo, useState, type CSSProperties } from 'react'

type Request = (path: string, init?: RequestInit) => Promise<any>

const card: CSSProperties = { background: 'white', padding: 20, marginBottom: 15, borderRadius: 12 }
const btn: CSSProperties = { padding: '8px 14px', borderRadius: 8, border: 'none', cursor: 'pointer' }
const green: CSSProperties = { ...btn, background: '#1f7a4d', color: 'white' }
const input: CSSProperties = { padding: 10, borderRadius: 8, border: '1px solid #c9d2cc' }

function errorText(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback
}

/* ============================ Rewards ============================ */

interface Loyalty {
  enabled: boolean
  balance: number
  balanceValue: number
  referralCode: string
  referralReward: { forYou: number; forFriend: number }
  referredCount: number
  referredBy: boolean
  ledger: { id: string; points: number; reason: string; orderNumber: string; createdAt: string }[]
}

const REASON_LABEL: Record<string, string> = {
  order: 'Points for a delivered order',
  referral_referrer: 'Referral reward',
  referral_welcome: 'Welcome reward',
}

function reasonText(reason: string) {
  if (REASON_LABEL[reason]) return REASON_LABEL[reason]
  if (reason.startsWith('redeemed ')) return `Redeemed for voucher ${reason.slice(9)}`
  if (reason.startsWith('admin: ')) return reason.slice(7)
  return reason
}

export function RewardsTab({ request }: { request: Request }) {
  const [data, setData] = useState<Loyalty | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [points, setPoints] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    setError('')
    try {
      setData(await request('/loyalty/me'))
    } catch (err) {
      setError(errorText(err, 'Could not load your rewards'))
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function redeem() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await request('/loyalty/redeem', { method: 'POST', body: JSON.stringify({ points: Number(points) }) })
      setMessage(`Your voucher code is ${result.code} (worth $${Number(result.value).toFixed(2)}). Enter it as a promo code at checkout. It expires on ${new Date(result.expiresAt).toLocaleDateString()}.`)
      setPoints('')
      await load()
    } catch (err) {
      setError(errorText(err, 'Could not redeem points'))
    } finally {
      setBusy(false)
    }
  }

  async function applyReferral() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await request('/loyalty/referral', { method: 'POST', body: JSON.stringify({ code }) })
      setMessage('Referral code applied. You and your friend get points after your first delivered order.')
      setCode('')
      await load()
    } catch (err) {
      setError(errorText(err, 'Could not apply the referral code'))
    } finally {
      setBusy(false)
    }
  }

  if (!data) return <p>{error || 'Loading...'}</p>
  if (!data.enabled) return <p>Loyalty rewards are not available right now.</p>

  return (
    <section>
      {error && <p style={{ color: 'red' }} role="alert">{error}</p>}
      {message && <p style={{ color: '#1f7a4d' }}>{message}</p>}

      <div style={card}>
        <h3 style={{ marginTop: 0 }}>Your points</h3>
        <p style={{ fontSize: 28, margin: '4px 0' }}><strong>{data.balance}</strong> points</p>
        <p style={{ margin: '4px 0' }}>Worth about ${data.balanceValue.toFixed(2)} in vouchers</p>
        <p>
          <input value={points} onChange={e => setPoints(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="Points to redeem" aria-label="Points to redeem" style={{ ...input, marginRight: 8 }} />
          <button onClick={redeem} disabled={busy || !points} style={green}>Redeem for a voucher</button>
        </p>
      </div>

      <div style={card}>
        <h3 style={{ marginTop: 0 }}>Refer a friend</h3>
        <p>Your code: <strong>{data.referralCode}</strong></p>
        <p style={{ margin: '4px 0' }}>
          When a friend uses your code and gets their first delivery, you receive {data.referralReward.forYou} points and they receive {data.referralReward.forFriend} points.
        </p>
        <p style={{ margin: '4px 0' }}>Friends referred so far: {data.referredCount}</p>
        {!data.referredBy && (
          <p>
            <input value={code} onChange={e => setCode(e.target.value)} placeholder="Have a friend's code?" aria-label="Referral code" style={{ ...input, marginRight: 8 }} />
            <button onClick={applyReferral} disabled={busy || !code.trim()} style={btn}>Apply code</button>
          </p>
        )}
      </div>

      <div style={card}>
        <h3 style={{ marginTop: 0 }}>Points history</h3>
        {data.ledger.length === 0 && <p>No points yet. You earn points on every delivered order.</p>}
        {data.ledger.map(row => (
          <p key={row.id} style={{ display: 'flex', justifyContent: 'space-between', margin: '6px 0' }}>
            <span>{reasonText(row.reason)}{row.orderNumber ? ` (${row.orderNumber})` : ''} <small>{new Date(row.createdAt).toLocaleDateString()}</small></span>
            <strong style={{ color: row.points < 0 ? '#b42318' : '#1f7a4d' }}>{row.points > 0 ? '+' : ''}{row.points}</strong>
          </p>
        ))}
      </div>
    </section>
  )
}

/* ========================= Prescription quote ========================= */

export interface PrescriptionQuote {
  status: string
  items: { name: string; quantity: number; unitPrice: number; lineTotal: number; substituteFor?: string; note?: string }[]
  total: number | null
  note: string
}

export function QuoteCard({ number, quote, request, onChanged }: { number: string; quote: PrescriptionQuote; request: Request; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!quote || quote.status === 'none') return null

  async function respond(accept: boolean) {
    setBusy(true)
    setError('')
    try {
      await request(`/prescriptions/${encodeURIComponent(number)}/quote/respond`, { method: 'POST', body: JSON.stringify({ accept }) })
      onChanged()
    } catch (err) {
      setError(errorText(err, 'Could not send your answer'))
    } finally {
      setBusy(false)
    }
  }

  const label: Record<string, string> = { sent: 'Waiting for your answer', accepted: 'You accepted this quote', rejected: 'You rejected this quote' }
  return (
    <div style={{ background: '#f3f8f5', borderRadius: 10, padding: 14, margin: '10px 0' }}>
      <strong>Price quote: {label[quote.status] ?? quote.status}</strong>
      {quote.items.map((item, index) => (
        <p key={index} style={{ margin: '6px 0' }}>
          {item.name} x{item.quantity} — ${item.lineTotal.toFixed(2)}
          {item.substituteFor ? <em> (substitute for {item.substituteFor})</em> : null}
          {item.note ? <small> — {item.note}</small> : null}
        </p>
      ))}
      <p style={{ margin: '6px 0' }}><strong>Total: ${Number(quote.total ?? 0).toFixed(2)}</strong></p>
      {quote.note && <p style={{ margin: '6px 0' }}>Pharmacist note: {quote.note}</p>}
      {error && <p style={{ color: 'red' }} role="alert">{error}</p>}
      {quote.status === 'sent' && (
        <p>
          <button onClick={() => void respond(true)} disabled={busy} style={green}>Accept quote</button>{' '}
          <button onClick={() => void respond(false)} disabled={busy} style={btn}>Reject quote</button>
        </p>
      )}
    </div>
  )
}

/* ========================== Order tracking ========================== */

interface Tracking {
  status: string
  addressLine: string
  rider: null | { name: string; phone: string; vehicle: string; latitude: number | null; longitude: number | null; recordedAt: string | null; stale: boolean }
  store: { name: string; address: string }
}

const STEPS = ['placed', 'preparing', 'ready_for_pickup', 'collected', 'out_for_delivery', 'delivered']

export function TrackingPanel({ orderNumber, request }: { orderNumber: string; request: Request }) {
  const [data, setData] = useState<Tracking | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    async function load() {
      try {
        const result = await request(`/orders/${encodeURIComponent(orderNumber)}/tracking`)
        if (alive) {
          setData(result)
          setError('')
        }
      } catch (err) {
        if (alive) setError(errorText(err, 'Could not load tracking'))
      }
    }
    void load()
    // Refresh every 15 seconds while the panel is open
    const timer = window.setInterval(() => void load(), 15000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [orderNumber])

  if (error) return <p style={{ color: 'red' }} role="alert">{error}</p>
  if (!data) return <p>Loading tracking...</p>

  const step = STEPS.indexOf(data.status)
  const rider = data.rider
  const hasLocation = Boolean(rider && rider.latitude != null && rider.longitude != null)
  return (
    <div style={{ background: '#f3f8f5', borderRadius: 10, padding: 14, margin: '10px 0' }}>
      <p style={{ margin: '4px 0' }}>
        {data.status === 'cancelled' ? 'This order was cancelled.' : STEPS.map((name, index) => (
          <span key={name} style={{ marginRight: 8, fontWeight: index === step ? 700 : 400, opacity: index <= step ? 1 : 0.45 }}>
            {index > 0 ? '› ' : ''}{name.replace(/_/g, ' ')}
          </span>
        ))}
      </p>
      <p style={{ margin: '4px 0' }}>From: {data.store.name}, {data.store.address}</p>
      {data.addressLine && <p style={{ margin: '4px 0' }}>To: {data.addressLine}</p>}
      {!rider && <p style={{ margin: '4px 0' }}>A rider has not been assigned yet.</p>}
      {rider && (
        <>
          <p style={{ margin: '4px 0' }}>Rider: {rider.name}{rider.phone ? ` · ${rider.phone}` : ''}{rider.vehicle ? ` · ${rider.vehicle}` : ''}</p>
          {hasLocation ? (
            <p style={{ margin: '4px 0' }}>
              Last seen {rider.recordedAt ? new Date(rider.recordedAt).toLocaleTimeString() : 'recently'}{rider.stale ? ' (location may be outdated)' : ''} ·{' '}
              <a href={`https://www.openstreetmap.org/?mlat=${rider.latitude}&mlon=${rider.longitude}#map=16/${rider.latitude}/${rider.longitude}`} target="_blank" rel="noreferrer">View on map</a>
            </p>
          ) : (
            <p style={{ margin: '4px 0' }}>The rider's live location is not available yet.</p>
          )}
        </>
      )}
    </div>
  )
}

/* ============================ Stores ============================ */

export interface PortalStore {
  id: string
  name: string
  address?: string
  city?: string
  openUntil?: string
  phone?: string
  pharmacist?: string
  rating?: number
  isOpen?: boolean
  acceptingOrders?: boolean
  orderEligible?: boolean
  orderEligibilityReason?: string
  deliveryDistanceKm?: number | null
  weeklyHours?: Record<string, unknown>
  mapLat?: number | null
  mapLng?: number | null
  deliveryCities?: string[]
}

export function storeAvailability(store: PortalStore) {
  if (store.orderEligible === false) return { open: false, label: store.orderEligibilityReason || 'Currently unavailable' }
  return { open: true, label: store.openUntil ? `Open until ${store.openUntil}` : 'Open' }
}

export function StorePicker({ stores, value, onChange, onDetails }: { stores: PortalStore[]; value: string; onChange: (id: string) => void; onDetails: () => void }) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'name' | 'nearest' | 'rating' | 'open'>('name')

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = stores.filter(store => !q || `${store.name} ${store.address ?? ''} ${store.city ?? ''}`.toLowerCase().includes(q))
    const byName = (a: PortalStore, b: PortalStore) => a.name.localeCompare(b.name)
    return [...list].sort((a, b) => {
      if (sort === 'nearest') return (a.deliveryDistanceKm ?? 1e9) - (b.deliveryDistanceKm ?? 1e9) || byName(a, b)
      if (sort === 'rating') return (b.rating ?? 0) - (a.rating ?? 0) || byName(a, b)
      if (sort === 'open') return Number(storeAvailability(b).open) - Number(storeAvailability(a).open) || byName(a, b)
      return byName(a, b)
    })
  }, [stores, query, sort])

  // Keep the selected store in the list even when the search hides it
  const selected = stores.find(store => store.id === value)
  const options = selected && !visible.some(store => store.id === selected.id) ? [selected, ...visible] : visible

  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search stores..." aria-label="Search stores" style={input} />
      <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} aria-label="Sort stores" style={input}>
        <option value="name">Sort: Name</option>
        <option value="nearest">Sort: Nearest</option>
        <option value="rating">Sort: Rating</option>
        <option value="open">Sort: Available first</option>
      </select>
      <select value={value} onChange={e => onChange(e.target.value)} aria-label="Store" style={{ ...input, padding: 12 }}>
        {options.map(store => (
          <option key={store.id} value={store.id}>
            {store.name}{storeAvailability(store).open ? '' : ' (unavailable)'}
          </option>
        ))}
      </select>
      {selected && (
        <>
          <span style={{ color: storeAvailability(selected).open ? '#1f7a4d' : '#b42318' }}>{storeAvailability(selected).label}</span>
          <button onClick={onDetails} style={btn}>Store details</button>
        </>
      )}
      {options.length === 0 && <span>No stores match your search.</span>}
    </div>
  )
}

interface StoreProduct { id: string; name: string; strength?: string; price: number; stock?: number; inStock?: boolean }

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

export function StoreDetails({ store, loadProducts, onClose }: { store: PortalStore; loadProducts: (storeId: string) => Promise<StoreProduct[]>; onClose: () => void }) {
  const [products, setProducts] = useState<StoreProduct[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    loadProducts(store.id)
      .then(list => alive && setProducts(list))
      .catch(err => alive && setError(errorText(err, 'Could not load the products')))
    return () => {
      alive = false
    }
  }, [store.id])

  const availability = storeAvailability(store)
  const hours = store.weeklyHours && typeof store.weeklyHours === 'object' ? store.weeklyHours : {}
  const hourRows = DAYS.filter(day => hours[day] != null && typeof hours[day] === 'object')

  return (
    <div style={{ ...card, border: '2px solid #1f7a4d' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0 }}>{store.name}</h3>
        <button onClick={onClose} style={btn}>Close</button>
      </div>
      <p style={{ color: availability.open ? '#1f7a4d' : '#b42318' }}><strong>{availability.label}</strong></p>
      <p style={{ margin: '4px 0' }}>Address: {[store.address, store.city].filter(Boolean).join(', ') || '—'}</p>
      <p style={{ margin: '4px 0' }}>Phone: {store.phone || '—'}</p>
      <p style={{ margin: '4px 0' }}>Pharmacist: {store.pharmacist || '—'}</p>
      {store.deliveryCities && store.deliveryCities.length > 0 && (
        <p style={{ margin: '4px 0' }}>Delivers to: {store.deliveryCities.join(', ')}</p>
      )}
      {store.mapLat != null && store.mapLng != null && (
        <p style={{ margin: '4px 0' }}>
          <a href={`https://www.google.com/maps?q=${store.mapLat},${store.mapLng}`} target="_blank" rel="noopener noreferrer">View on Google Maps</a>
        </p>
      )}
      {hourRows.length > 0 ? (
        <div style={{ margin: '8px 0' }}>
          <strong>Opening hours</strong>
          {hourRows.map(day => {
            const row = hours[day] as { open?: string; close?: string; closed?: boolean; isClosed?: boolean }
            const closed = row.closed || row.isClosed
            return <p key={day} style={{ margin: '2px 0', textTransform: 'capitalize' }}>{day}: {closed ? 'Closed' : `${row.open ?? '?'} - ${row.close ?? '?'}`}</p>
          })}
        </div>
      ) : (
        <p style={{ margin: '4px 0' }}>Opening hours: {store.openUntil ? `open until ${store.openUntil}` : '—'}</p>
      )}
      <strong>Products</strong>
      {error && <p style={{ color: 'red' }} role="alert">{error}</p>}
      {!products && !error && <p>Loading...</p>}
      {products && products.length === 0 && <p>No products listed yet.</p>}
      {products && products.slice(0, 40).map(product => (
        <p key={product.id} style={{ margin: '4px 0' }}>
          {product.name} {product.strength} — ${Number(product.price).toFixed(2)}
          {product.inStock === false || (product.stock !== undefined && product.stock <= 0) ? ' (out of stock)' : ''}
        </p>
      ))}
    </div>
  )
}

/* ===================== Reminders and family ===================== */

interface FamilyMember {
  id: string
  name: string
  relation: string
  birthYear: number | null
  notes: string
}

interface ReminderRow {
  id: string
  medicine: string
  time: string
  frequency: string
  enabled: boolean
  kind: string
  intervalDays: number
  nextFireAt: string | null
  memberId: string | null
  memberName: string
  snoozedUntil: string | null
}

const FREQUENCIES = ['Every day', 'Twice a day', 'Three times a day', 'Every week', 'As needed']
const emptyMember = { name: '', relation: '', birthYear: '', notes: '' }

/** Family profiles and medicine reminders, both backed by the customer's account. */
export function HealthTab({ request }: { request: Request }) {
  const [members, setMembers] = useState<FamilyMember[]>([])
  const [reminders, setReminders] = useState<ReminderRow[]>([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [memberForm, setMemberForm] = useState(emptyMember)
  const [editingId, setEditingId] = useState('')
  const [reminderForm, setReminderForm] = useState({ medicine: '', time: '08:00', frequency: FREQUENCIES[0], memberId: '' })

  async function load() {
    try {
      const [family, mine] = await Promise.all([request('/family/mine'), request('/reminders/mine')])
      setMembers(family.members || [])
      setReminders(mine.reminders || [])
    } catch (err) {
      setError(errorText(err, 'Could not load your reminders'))
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await action()
      setMessage(success)
      await load()
      return true
    } catch (err) {
      setError(errorText(err, 'Something went wrong'))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function saveMember() {
    if (!memberForm.name.trim()) {
      setError('Enter a name for the family member.')
      return
    }
    const year = memberForm.birthYear.trim() ? Number(memberForm.birthYear) : null
    if (year !== null && (!Number.isInteger(year) || year < 1900 || year > new Date().getFullYear())) {
      setError('Enter a valid birth year, for example 1985.')
      return
    }
    const body = JSON.stringify({ name: memberForm.name, relation: memberForm.relation, birthYear: year, notes: memberForm.notes })
    const done = await run(
      () => request(editingId ? `/family/${encodeURIComponent(editingId)}` : '/family', { method: editingId ? 'PATCH' : 'POST', body }),
      editingId ? 'Family member updated.' : 'Family member added.',
    )
    if (done) {
      setMemberForm(emptyMember)
      setEditingId('')
    }
  }

  async function addReminder() {
    if (!reminderForm.medicine.trim()) {
      setError('Enter the medicine name for the reminder.')
      return
    }
    const done = await run(
      () =>
        request('/reminders', {
          method: 'POST',
          body: JSON.stringify({
            medicine: reminderForm.medicine,
            time: reminderForm.time,
            frequency: reminderForm.frequency,
            memberId: reminderForm.memberId || undefined,
          }),
        }),
      'Reminder added.',
    )
    if (done) setReminderForm({ ...reminderForm, medicine: '' })
  }

  const doseReminders = reminders.filter(item => item.kind !== 'reorder')
  const refillReminders = reminders.filter(item => item.kind === 'reorder')

  return (
    <section>
      {error && <p role="alert" style={{ color: 'red' }}>{error}</p>}
      {message && <p role="status" style={{ color: '#1f7a4d' }}>{message}</p>}

      <div style={card}>
        <h2 style={{ marginTop: 0 }}>Family profiles</h2>
        <p style={{ color: '#555' }}>Add the people you buy medicine for, then set reminders for each of them.</p>
        {members.length === 0 && <p>No family members yet.</p>}
        {members.map(member => (
          <div key={member.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderTop: '1px solid #eee' }}>
            <div>
              <strong>{member.name}</strong>
              <div style={{ color: '#555' }}>{[member.relation, member.birthYear ? `born ${member.birthYear}` : '', member.notes].filter(Boolean).join(' • ')}</div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                style={btn}
                onClick={() => {
                  setEditingId(member.id)
                  setMemberForm({ name: member.name, relation: member.relation, birthYear: member.birthYear ? String(member.birthYear) : '', notes: member.notes })
                }}
              >
                Edit
              </button>
              <button
                style={btn}
                disabled={busy}
                onClick={() => {
                  if (window.confirm(`Remove ${member.name}?`)) void run(() => request(`/family/${encodeURIComponent(member.id)}`, { method: 'DELETE' }), 'Family member removed.')
                }}
              >
                Remove
              </button>
            </div>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <input style={input} aria-label="Family member name" placeholder="Name" value={memberForm.name} onChange={e => setMemberForm({ ...memberForm, name: e.target.value })} />
          <input style={input} aria-label="Relation" placeholder="Relation (e.g. Mother)" value={memberForm.relation} onChange={e => setMemberForm({ ...memberForm, relation: e.target.value })} />
          <input style={{ ...input, width: 110 }} aria-label="Birth year" placeholder="Birth year" inputMode="numeric" value={memberForm.birthYear} onChange={e => setMemberForm({ ...memberForm, birthYear: e.target.value })} />
          <input style={input} aria-label="Notes" placeholder="Notes (allergies, conditions)" value={memberForm.notes} onChange={e => setMemberForm({ ...memberForm, notes: e.target.value })} />
          <button style={green} disabled={busy} onClick={() => void saveMember()}>{editingId ? 'Save changes' : 'Add member'}</button>
          {editingId && <button style={btn} onClick={() => { setEditingId(''); setMemberForm(emptyMember) }}>Cancel</button>}
        </div>
      </div>

      <div style={card}>
        <h2 style={{ marginTop: 0 }}>Medicine reminders</h2>
        {doseReminders.length === 0 && <p>No medicine reminders yet.</p>}
        {doseReminders.map(item => (
          <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderTop: '1px solid #eee', opacity: item.enabled ? 1 : 0.6 }}>
            <div>
              <strong>{item.medicine}</strong>
              <div style={{ color: '#555' }}>
                {item.time} • {item.frequency}
                {item.memberName ? ` • for ${item.memberName}` : ''}
                {item.snoozedUntil && new Date(item.snoozedUntil) > new Date() ? ` • snoozed until ${new Date(item.snoozedUntil).toLocaleTimeString()}` : ''}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button style={btn} disabled={busy} onClick={() => void run(() => request(`/reminders/${encodeURIComponent(item.id)}/toggle`, { method: 'POST' }), item.enabled ? 'Reminder paused.' : 'Reminder turned on.')}>
                {item.enabled ? 'Pause' : 'Turn on'}
              </button>
              <button style={btn} disabled={busy} onClick={() => void run(() => request(`/reminders/${encodeURIComponent(item.id)}/snooze`, { method: 'POST', body: JSON.stringify({ hours: 4 }) }), 'Snoozed for 4 hours.')}>
                Snooze 4h
              </button>
              <button style={btn} disabled={busy} onClick={() => void run(() => request(`/reminders/${encodeURIComponent(item.id)}`, { method: 'DELETE' }), 'Reminder deleted.')}>
                Delete
              </button>
            </div>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <input style={input} aria-label="Medicine name" placeholder="Medicine name" value={reminderForm.medicine} onChange={e => setReminderForm({ ...reminderForm, medicine: e.target.value })} />
          <input style={input} aria-label="Reminder time" type="time" value={reminderForm.time} onChange={e => setReminderForm({ ...reminderForm, time: e.target.value })} />
          <select style={input} aria-label="How often" value={reminderForm.frequency} onChange={e => setReminderForm({ ...reminderForm, frequency: e.target.value })}>
            {FREQUENCIES.map(item => <option key={item}>{item}</option>)}
          </select>
          <select style={input} aria-label="For whom" value={reminderForm.memberId} onChange={e => setReminderForm({ ...reminderForm, memberId: e.target.value })}>
            <option value="">For me</option>
            {members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
          <button style={green} disabled={busy} onClick={() => void addReminder()}>Add reminder</button>
        </div>
      </div>

      {refillReminders.length > 0 && (
        <div style={card}>
          <h2 style={{ marginTop: 0 }}>Refill reminders</h2>
          {refillReminders.map(item => (
            <div key={item.id} style={{ padding: '8px 0', borderTop: '1px solid #eee' }}>
              <strong>{item.medicine}</strong>
              <div style={{ color: '#555' }}>
                Every {item.intervalDays} days{item.nextFireAt ? ` • next on ${new Date(item.nextFireAt).toLocaleDateString()}` : ''}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
