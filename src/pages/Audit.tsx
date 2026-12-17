import { useEffect, useState } from 'react'
import { useDashboard } from '../context/DashboardContext'
import { formatWhen } from '../lib/format'
import { apiFetch, prefetchGet } from '../services/http'

interface AuditItem {
  id: string
  action: string
  detail: string
  actor: string
  storeCode: string
  storeName: string
  createdAt: string
}

const ACTION_PREFIXES = [
  { value: '', label: 'All actions' },
  { value: 'order.', label: 'Orders (order.*)' },
  { value: 'product.', label: 'Products (product.*)' },
  { value: 'pos.', label: 'POS Billing (pos.*)' },
  { value: 'purchasing.', label: 'Purchasing (purchasing.*)' },
  { value: 'cod.', label: 'COD (cod.*)' },
  { value: 'khata.', label: 'Khata (khata.*)' },
  { value: 'accounting.', label: 'Accounting (accounting.*)' },
  { value: 'messages.', label: 'Messages (messages.*)' },
  { value: 'reviews.', label: 'Reviews (reviews.*)' },
  { value: 'scanner.', label: 'Scanner (scanner.*)' },
  { value: 'team.', label: 'Team (team.*)' },
]

export function AuditPage() {
  const { snapshot } = useDashboard()
  const data = snapshot!
  const [store, setStore] = useState('all')
  const [action, setAction] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [items, setItems] = useState<AuditItem[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const isOwner = data.admin.roleKey === 'ADMIN'
  const limit = 50

  useEffect(() => {
    if (!isOwner) return
    let cancel = false
    setLoading(true)
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (store !== 'all') params.set('storeId', store)
    if (action) params.set('action', action)
    if (q.trim()) params.set('q', q.trim())
    apiFetch(`/admin/audit-log?${params.toString()}`)
      .then((payload) => {
        if (cancel) return
        const res = payload as { items: AuditItem[]; total?: number }
        setItems(res.items)
        const nextTotal = res.total ?? res.items.length
        setTotal(nextTotal)
        setError('')
        if (page * limit < nextTotal) {
          const nextParams = new URLSearchParams(params)
          nextParams.set('page', String(page + 1))
          void prefetchGet(`/admin/audit-log?${nextParams.toString()}`)
        }
      })
      .catch((err: unknown) => {
        if (cancel) return
        setError(err instanceof Error ? err.message : 'Could not load the audit log')
      })
      .finally(() => {
        if (!cancel) setLoading(false)
      })
    return () => {
      cancel = true
    }
  }, [action, isOwner, page, q, store])

  if (!isOwner) {
    return (
      <div className="page-head">
        <div>
          <h1>Audit Logs</h1>
          <p className="sub">Only the pharmacy owner can view the audit log.</p>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Audit Logs</h1>
          <p className="sub">Who did what, where, and when. Latest 200 entries.</p>
        </div>
      </div>
      <article className="card">
        <div className="block-head">
          <h2>Activity</h2>
          <span className="count-pill">{loading ? 'Loading' : `${items.length} of ${total} entries`}</span>
        </div>
        <div className="btn-row mt">
          <label className="field">Search
            <input
              type="search"
              value={q}
              onChange={(event) => {
                setQ(event.target.value)
                setPage(1)
              }}
              placeholder="Search actor, action, store, or detail"
            />
          </label>
          <label className="field">Action
            <select
              value={action}
              onChange={(event) => {
                setAction(event.target.value)
                setPage(1)
              }}
            >
              {ACTION_PREFIXES.map((opt) => (
                <option key={opt.value || 'all'} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>
          <label className="field">Store
            <select
              value={store}
              onChange={(event) => {
                setStore(event.target.value)
                setPage(1)
              }}
            >
              <option value="all">All stores</option>
              {data.pharmacies.map((pharmacy) => (
                <option key={pharmacy.id} value={pharmacy.id}>{pharmacy.name}</option>
              ))}
            </select>
          </label>
        </div>
        {error ? <p className="sub mt">{error}</p> : null}
        {!loading && !error && items.length === 0 ? (
          <div className="empty">No audit entries yet.</div>
        ) : (
          <div className="table-wrap table-static mt">
            <table>
              <thead>
                <tr><th>When</th><th>Who</th><th>Action</th><th>Store</th><th>Detail</th></tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>{formatWhen(item.createdAt)}</td>
                    <td>{item.actor}</td>
                    <td>{item.action}</td>
                    <td>{item.storeName ? `${item.storeName}${item.storeCode ? ` (${item.storeCode})` : ''}` : '-'}</td>
                    <td>{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {total > limit ? (
          <div className="btn-row mt" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="sub">
              Page {page} of {Math.max(1, Math.ceil(total / limit))}
            </span>
            <div className="btn-row">
              <button
                type="button"
                className="btn-ghost"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn-ghost"
                disabled={page * limit >= total || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        ) : null}
      </article>
    </>
  )
}