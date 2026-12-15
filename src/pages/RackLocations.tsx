import { useCallback, useEffect, useRef, useState } from 'react'
import { MapPin, Save } from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import { formatExpiry } from '../lib/expiry-Status'
import { apiFetch } from '../services/http'

interface RackProduct {
  id: string
  storeId: string
  name: string
  sku: string
  stock: number
  batch: string
  expiry: string
  rackLocation: string
}

export function RackLocationsPage() {
  const { snapshot, activeStoreId, notify } = useDashboard()
  const stores = snapshot?.pharmacies ?? []
  const [storeId, setStoreId] = useState(activeStoreId || stores[0]?.id || '')
  const effectiveStoreId = activeStoreId || storeId || stores[0]?.id || ''

  const [q, setQ] = useState('')
  const [items, setItems] = useState<RackProduct[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<string | null>(null)
  const reqSeqRef = useRef(0)

  const load = useCallback(async () => {
    if (!effectiveStoreId) {
      setItems([])
      setLoading(false)
      return
    }
    const seq = ++reqSeqRef.current
    setLoading(true)
    try {
      const params = new URLSearchParams({ storeId: effectiveStoreId })
      if (q.trim()) params.set('q', q.trim())
      const res = (await apiFetch(`/admin/erp/racks?${params}`)) as { items: RackProduct[] }
      if (seq !== reqSeqRef.current) return
      setItems(res.items)
      const nextDrafts: Record<string, string> = {}
      res.items.forEach((row) => {
        nextDrafts[row.id] = row.rackLocation || ''
      })
      setDrafts(nextDrafts)
    } catch (err) {
      if (seq !== reqSeqRef.current) return
      notify(err instanceof Error ? err.message : 'Could not load rack locations')
    } finally {
      if (seq === reqSeqRef.current) setLoading(false)
    }
  }, [effectiveStoreId, q, notify])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load()
    }, 180)
    return () => window.clearTimeout(timer)
  }, [load])

  async function saveRack(id: string) {
    setSavingId(id)
    try {
      await apiFetch(`/admin/erp/racks/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ rackLocation: drafts[id] ?? '' }),
      })
      notify('Rack / shelf location saved')
      await load()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save rack location')
    } finally {
      setSavingId(null)
    }
  }

  return (
    <div className="erp-stack">
      <div className="erp-page-head">
        <div>
          <h1 className="erp-h1">Rack / Shelf / Bin Locations</h1>
          <p className="erp-sub">Assign physical shelf &amp; bin codes so dispensers find medicines instantly.</p>
        </div>
        {!activeStoreId ? (
          <select className="select" value={effectiveStoreId} onChange={(e) => setStoreId(e.target.value)} aria-label="Branch">
            {stores.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        ) : null}
      </div>

      <div className="card">
        <div className="toolbar">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by medicine name, SKU, or rack code..."
          />
          <button type="button" onClick={() => void load()}>Search</button>
        </div>

        {loading ? (
          <div className="empty mt">Loading rack map…</div>
        ) : !items.length ? (
          <div className="empty mt">No products found for this branch.</div>
        ) : (
          <div className="table-wrap mt">
            <table>
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th>SKU</th>
                  <th>Stock</th>
                  <th>Batch / Expiry</th>
                  <th>Rack / Shelf / Bin</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <MapPin size={14} style={{ marginRight: 5, verticalAlign: '-2px', color: '#0f766e' }} />
                      <strong>{item.name}</strong>
                    </td>
                    <td>{item.sku}</td>
                    <td>{item.stock}</td>
                    <td>{item.batch || '—'} · {formatExpiry(item.expiry)}</td>
                    <td>
                      <input
                        value={drafts[item.id] ?? ''}
                        onChange={(e) => setDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        placeholder="e.g. Rack A · Shelf 2 · Bin 4"
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="primary"
                        disabled={savingId === item.id}
                        onClick={() => void saveRack(item.id)}
                      >
                        <Save size={13} style={{ marginRight: 4, verticalAlign: '-2px' }} />
                        {savingId === item.id ? 'Saving…' : 'Save'}
                      </button>
                    </td>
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
