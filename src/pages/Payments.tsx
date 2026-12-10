import { useCallback, useEffect, useMemo, useState } from 'react'
import { useDashboard } from '../context/DashboardContext'
import { money } from '../lib/format'
import { apiFetch } from '../services/http'

type PaymentRow = {
  id: string
  transactionId: string
  amount: number
  method: string
  paymentLabel: string
  status: 'pending' | 'processing' | 'succeeded' | 'failed'
  cardLast4: string
  cardBrand: string
  cardholderName: string
  failureMessage?: string
  orderNumber?: string
  orderNumbers: string[]
  storeNames: string[]
  paidAt: string | null
  createdAt: string
  customer?: { id: string; name: string; email: string }
}

type CodRow = {
  id: string
  orderNumber: string
  customer: { id: string; name: string; email: string }
  storeName: string
  amount: number
  status: 'collected' | 'due' | 'cancelled'
  collectedAmount: number | null
  collectedAt: string | null
  createdAt: string
}

type Summary = {
  totalAttempts: number
  succeeded: number
  failed: number
  succeededAmount: number
  failedAmount: number
  cod?: { orders: number; collected: number; collectedAmount: number; due: number; dueAmount: number }
  receivedAmount?: number
}

type Payload = {
  testMode: true
  summary: Summary
  transactions: PaymentRow[]
  codPayments?: CodRow[]
}

type Kind = 'all' | 'cod' | 'card'

/** One display row for either a card transaction or a Cash on Delivery order. */
type Row = {
  id: string
  at: string
  reference: string
  customer: string
  email: string
  method: string
  detail: string
  statusLabel: string
  tone: 'ok' | 'warn' | ''
  note: string
  amount: number
  order: string
  store: string
}

function fromCard(row: PaymentRow): Row {
  return {
    id: row.id,
    at: row.createdAt,
    reference: row.transactionId,
    customer: row.customer?.name || row.cardholderName || '—',
    email: row.customer?.email || '',
    method: row.paymentLabel || row.method,
    detail: row.cardBrand ? `${row.cardBrand} •••• ${row.cardLast4}` : '—',
    statusLabel: row.status === 'succeeded' ? 'Paid' : row.status === 'failed' ? 'Failed' : row.status,
    tone: row.status === 'succeeded' ? 'ok' : row.status === 'failed' ? 'warn' : '',
    note: row.failureMessage ?? '',
    amount: row.amount,
    order: row.orderNumbers.length ? row.orderNumbers.join(', ') : row.orderNumber || (row.status === 'failed' ? 'Not placed' : '—'),
    store: row.storeNames.join(' · '),
  }
}

function fromCod(row: CodRow): Row {
  return {
    id: row.id,
    at: row.collectedAt ?? row.createdAt,
    reference: 'Cash on Delivery',
    customer: row.customer.name || '—',
    email: row.customer.email,
    method: 'Cash on Delivery',
    detail: row.status === 'collected' && row.collectedAmount != null ? `Collected ${money(row.collectedAmount)}` : 'Cash at the door',
    statusLabel: row.status === 'collected' ? 'Cash collected' : row.status === 'due' ? 'Cash due' : 'Cancelled',
    tone: row.status === 'collected' ? 'ok' : row.status === 'due' ? '' : 'warn',
    note: '',
    amount: row.amount,
    order: row.orderNumber,
    store: row.storeName,
  }
}

export function PaymentsPage() {
  const { activeStoreId, notify } = useDashboard()
  const [rows, setRows] = useState<Row[]>([])
  const [summary, setSummary] = useState<Summary | null>(null)
  const [kind, setKind] = useState<Kind>('all')
  const [status, setStatus] = useState<'all' | 'succeeded' | 'failed'>('all')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (kind !== 'all') params.set('kind', kind)
      if (status !== 'all') params.set('status', status)
      if (query.trim()) params.set('q', query.trim())
      if (activeStoreId) params.set('storeId', activeStoreId)
      const data = (await apiFetch(`/admin/payments?${params.toString()}`)) as Payload
      const merged = [...data.transactions.map(fromCard), ...(data.codPayments ?? []).map(fromCod)]
      merged.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      setRows(merged)
      setSummary(data.summary)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not load payments')
    } finally {
      setLoading(false)
    }
  }, [activeStoreId, kind, notify, query, status])

  useEffect(() => {
    void load()
  }, [load])

  const filteredNote = useMemo(() => {
    if (!summary) return ''
    return `${summary.succeeded} cards paid · ${summary.failed} failed · ${summary.cod?.collected ?? 0} cash collected`
  }, [summary])

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Payments</h1>
          <p className="sub">
            Every payment method in the app: Cash on Delivery and card payments. Cards run in TEST MODE and only the brand and last 4 digits are stored.
          </p>
        </div>
        <button className="btn-soft" type="button" onClick={() => void load()} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      <section className="order-summary-strip">
        <article className="card">
          <div className="stat-top">Total received</div>
          <div className="order-strip-value">{money(summary?.receivedAmount ?? summary?.succeededAmount ?? 0)}</div>
          <p className="sub">Cards paid + cash collected</p>
        </article>
        <article className="card">
          <div className="stat-top">Card payments</div>
          <div className="order-strip-value">{money(summary?.succeededAmount ?? 0)}</div>
          <p className="sub">{summary?.succeeded ?? 0} paid · {summary?.failed ?? 0} failed ({money(summary?.failedAmount ?? 0)})</p>
        </article>
        <article className="card">
          <div className="stat-top">Cash collected</div>
          <div className="order-strip-value">{money(summary?.cod?.collectedAmount ?? 0)}</div>
          <p className="sub">{summary?.cod?.collected ?? 0} COD orders</p>
        </article>
        <article className="card">
          <div className="stat-top">Cash still due</div>
          <div className="order-strip-value">{money(summary?.cod?.dueAmount ?? 0)}</div>
          <p className="sub">{summary?.cod?.due ?? 0} COD orders waiting</p>
        </article>
      </section>
      <p className="sub" style={{ margin: '-4px 0 12px' }}>{filteredNote}</p>

      <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <select value={kind} onChange={(event) => setKind(event.target.value as Kind)} aria-label="Payment method">
          <option value="all">All methods</option>
          <option value="cod">Cash on Delivery</option>
          <option value="card">Cards (debit and credit)</option>
        </select>
        <select value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
          <option value="all">All statuses</option>
          <option value="succeeded">Card paid</option>
          <option value="failed">Card failed</option>
        </select>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search txn, order, customer…"
          style={{ minWidth: 240 }}
        />
      </div>

      <div className="card table-card">
        {rows.length === 0 ? (
          <div className="empty">{loading ? 'Loading payments…' : 'No payments yet.'}</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Reference</th>
                <th>Customer</th>
                <th>Method</th>
                <th>Details</th>
                <th>Status</th>
                <th>Amount</th>
                <th>Order</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{new Date(row.at).toLocaleString()}</td>
                  <td>
                    <code>{row.reference}</code>
                  </td>
                  <td>
                    <div>{row.customer}</div>
                    <div className="sub">{row.email}</div>
                  </td>
                  <td>{row.method}</td>
                  <td>{row.detail}</td>
                  <td>
                    <span className={`pill ${row.tone}`}>{row.statusLabel}</span>
                    {row.note ? <div className="sub">{row.note}</div> : null}
                  </td>
                  <td>{money(row.amount)}</td>
                  <td>
                    {row.order}
                    {row.store ? <div className="sub">{row.store}</div> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  )
}
