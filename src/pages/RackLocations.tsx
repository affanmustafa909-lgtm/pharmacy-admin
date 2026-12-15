import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Layers, MapPin, Save } from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import { expiryLabel, expiryState, formatExpiry } from '../lib/expiry-Status'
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

function parseRackCoords(raw: string): { rack: string; shelf: string; bin: string } {
  const clean = raw.trim()
  if (!clean) return { rack: 'Unassigned', shelf: 'No shelf assigned', bin: '—' }
  const parts = clean
    .split(/[·/|,-]+/)
    .map((p) => p.trim())
    .filter(Boolean)
  return {
    rack: parts[0] || 'Unassigned',
    shelf: parts[1] || 'General Shelf',
    bin: parts[2] || clean,
  }
}

export function RackLocationsPage() {
  const { snapshot, activeStoreId, notify, go } = useDashboard()
  const stores = snapshot?.pharmacies ?? []
  const [storeId, setStoreId] = useState(activeStoreId || stores[0]?.id || '')
  const effectiveStoreId = activeStoreId || storeId || stores[0]?.id || ''

  const [q, setQ] = useState('')
  const [viewMode, setViewMode] = useState<'visual' | 'table'>('visual')
  const [selectedRack, setSelectedRack] = useState<string>('all')
  const [items, setItems] = useState<RackProduct[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<string | null>(null)
  const reqSeqRef = useRef(0)

  const lowStockThreshold = snapshot?.settings?.lowStockThreshold ?? 10

  const summary = useMemo(() => {
    let assigned = 0
    let unassigned = 0
    let lowStock = 0
    let expiryRisk = 0
    for (const item of items) {
      if (item.rackLocation?.trim()) assigned += 1
      else unassigned += 1
      if (item.stock <= lowStockThreshold) lowStock += 1
      const exp = expiryState(item.expiry)
      if (exp === 'expired' || exp === 'soon') expiryRisk += 1
    }
    return { total: items.length, assigned, unassigned, lowStock, expiryRisk }
  }, [items, lowStockThreshold])

  const rackTree = useMemo(() => {
    const racks = new Map<string, Map<string, Array<RackProduct & { parsed: { rack: string; shelf: string; bin: string } }>>>()
    for (const item of items) {
      const parsed = parseRackCoords(item.rackLocation || '')
      if (!racks.has(parsed.rack)) racks.set(parsed.rack, new Map())
      const shelves = racks.get(parsed.rack)!
      if (!shelves.has(parsed.shelf)) shelves.set(parsed.shelf, [])
      shelves.get(parsed.shelf)!.push({ ...item, parsed })
    }
    const rackNames = [...racks.keys()].sort((a, b) => {
      if (a === 'Unassigned') return 1
      if (b === 'Unassigned') return -1
      return a.localeCompare(b)
    })
    return { racks, rackNames }
  }, [items])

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
        <div className="btn-row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="btn-soft" onClick={() => go('medicines')}>
            Medicines &amp; Batches
          </button>
          <button type="button" className="btn-soft" onClick={() => go('purchasing')}>
            GRN &amp; Transfers
          </button>
          {!activeStoreId ? (
            <select className="select" value={effectiveStoreId} onChange={(e) => setStoreId(e.target.value)} aria-label="Branch">
              {stores.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          ) : null}
        </div>
      </div>

      <div className="erp-kpi-grid">
        <div className="erp-kpi-card">
          <span className="erp-kpi-label">SKUs in Branch</span>
          <div className="erp-kpi-val">{summary.total}</div>
        </div>
        <div className="erp-kpi-card">
          <span className="erp-kpi-label">Assigned Bins</span>
          <div className="erp-kpi-val">{summary.assigned}</div>
        </div>
        <div className="erp-kpi-card">
          <span className="erp-kpi-label">Unassigned</span>
          <div className="erp-kpi-val">{summary.unassigned}</div>
        </div>
        <div className="erp-kpi-card">
          <span className="erp-kpi-label">Low / Out of Stock</span>
          <div className="erp-kpi-val">{summary.lowStock}</div>
        </div>
        <div className="erp-kpi-card">
          <span className="erp-kpi-label">Expiry Risk</span>
          <div className="erp-kpi-val">{summary.expiryRisk}</div>
        </div>
      </div>

      <div className="card">
        <div className="toolbar" style={{ flexWrap: 'wrap', gap: 8 }}>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by medicine name, SKU, or rack code..."
            style={{ flex: '1 1 220px' }}
          />
          <button type="button" onClick={() => void load()}>Search</button>
          <button
            type="button"
            className={viewMode === 'visual' ? 'chip is-on' : 'chip'}
            onClick={() => setViewMode('visual')}
          >
            <Layers size={13} /> Visual Rack Map
          </button>
          <button
            type="button"
            className={viewMode === 'table' ? 'chip is-on' : 'chip'}
            onClick={() => setViewMode('table')}
          >
            Table View
          </button>
        </div>

        {loading ? (
          <div className="empty mt">Loading rack map…</div>
        ) : !items.length ? (
          <div className="empty mt">No products found for this branch.</div>
        ) : viewMode === 'visual' ? (
          <div className="mt">
            <div className="btn-row" style={{ flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
              <button
                type="button"
                className={selectedRack === 'all' ? 'chip is-on' : 'chip'}
                onClick={() => setSelectedRack('all')}
              >
                All Racks ({rackTree.rackNames.length})
              </button>
              {rackTree.rackNames.map((rackName) => (
                <button
                  key={rackName}
                  type="button"
                  className={selectedRack === rackName ? 'chip is-on' : 'chip'}
                  onClick={() => setSelectedRack(rackName)}
                >
                  {rackName}
                </button>
              ))}
            </div>

            <div className="rack-tree">
              {rackTree.rackNames
                .filter((rackName) => selectedRack === 'all' || selectedRack === rackName)
                .map((rackName) => {
                  const shelves = rackTree.racks.get(rackName)!
                  return (
                    <div key={rackName} className="rack-group">
                      <div className="rack-group-head">
                        <strong>
                          <MapPin size={14} style={{ verticalAlign: '-2px', color: 'var(--teal)', marginRight: 6 }} />
                          {rackName}
                        </strong>
                        <span className="sub">{shelves.size} shelf group(s)</span>
                      </div>
                      {[...shelves.entries()].map(([shelfName, bins]) => (
                        <div key={shelfName} className="rack-shelf-block">
                          <div className="rack-shelf-title">{shelfName} · {bins.length} bin(s)</div>
                          <div className="rack-bin-grid">
                            {bins.map((item) => {
                              const exp = expiryState(item.expiry)
                              const stockTone = item.stock <= 0 ? 'off' : item.stock <= lowStockThreshold ? '' : 'on'
                              const stockText = item.stock <= 0 ? 'Out of stock' : item.stock <= lowStockThreshold ? `Low (${item.stock})` : `${item.stock} units`
                              return (
                                <div key={item.id} className="rack-bin-card">
                                  <div className="block-head" style={{ marginBottom: 6 }}>
                                    <div>
                                      <strong>{item.name}</strong>
                                      <div className="sub">{item.sku} · Bin: {item.parsed.bin}</div>
                                    </div>
                                    <span className={`tag ${stockTone}`}>{stockText}</span>
                                  </div>
                                  <div className="sub" style={{ marginBottom: 8 }}>
                                    Batch {item.batch || '—'} · {formatExpiry(item.expiry)} · <strong>{expiryLabel(exp)}</strong>
                                  </div>
                                  <div className="inline-actions">
                                    <input
                                      value={drafts[item.id] ?? ''}
                                      onChange={(e) => setDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                                      placeholder="Rack A · Shelf 2 · Bin 4"
                                      style={{ flex: 1, minWidth: 0 }}
                                    />
                                    <button
                                      type="button"
                                      className="primary"
                                      disabled={savingId === item.id}
                                      onClick={() => void saveRack(item.id)}
                                    >
                                      <Save size={13} /> {savingId === item.id ? '…' : 'Save'}
                                    </button>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                })}
            </div>
          </div>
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
