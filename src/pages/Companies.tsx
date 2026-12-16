import { useCallback, useEffect, useMemo, useState } from 'react'
import { Building2, Pencil, Plus, Trash2 } from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import { apiFetch } from '../services/http'

interface Company {
  id: string
  name: string
  code: string
}

export function CompaniesPage() {
  const { snapshot, notify } = useDashboard()
  const [companies, setCompanies] = useState<Company[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = (await apiFetch('/admin/companies')) as { companies?: Company[]; items?: Company[] }
      setCompanies(res.companies ?? res.items ?? [])
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load companies')
    } finally {
      setLoading(false)
    }
  }, [notify])

  useEffect(() => {
    void load()
  }, [load])

  const skuCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const med of snapshot?.medicines ?? []) {
      if (med.companyId) map.set(med.companyId, (map.get(med.companyId) ?? 0) + 1)
    }
    return map
  }, [snapshot?.medicines])

  const catalogBrands = useMemo(() => {
    const existingNames = new Set(companies.map((c) => c.name.toLowerCase()))
    const counts = new Map<string, number>()
    for (const med of snapshot?.medicines ?? []) {
      const b = med.brand?.trim()
      if (b && !existingNames.has(b.toLowerCase())) {
        counts.set(b, (counts.get(b) ?? 0) + 1)
      }
    }
    return Array.from(counts.entries()).map(([brandName, count]) => ({ brandName, count }))
  }, [companies, snapshot?.medicines])

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    if (!term) return companies
    return companies.filter((c) => `${c.name} ${c.code}`.toLowerCase().includes(term))
  }, [companies, q])

  async function saveCompany(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    try {
      if (editingId) {
        await apiFetch(`/admin/companies/${encodeURIComponent(editingId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: name.trim(), code: code.trim() }),
        })
        notify('Company updated')
      } else {
        await apiFetch('/admin/companies', {
          method: 'POST',
          body: JSON.stringify({ name: name.trim(), code: code.trim() }),
        })
        notify('Company saved')
      }
      setName('')
      setCode('')
      setEditingId(null)
      await load()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save company')
    } finally {
      setSaving(false)
    }
  }

  async function removeCompany(item: Company) {
    if (!window.confirm(`Delete manufacturer "${item.name}"?`)) return
    try {
      await apiFetch(`/admin/companies/${encodeURIComponent(item.id)}`, { method: 'DELETE' })
      notify('Company deleted')
      await load()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete company')
    }
  }

  return (
    <div className="erp-stack">
      <div className="erp-page-head">
        <div>
          <h1 className="erp-h1">Pharmaceutical Companies</h1>
          <p className="erp-sub">Manage medicine manufacturers &amp; brands linked to your catalog.</p>
        </div>
        <span className="erp-badge erp-badge-green">{companies.length} Companies</span>
      </div>

      <div className="split-panel">
        <form className="card" onSubmit={(e) => void saveCompany(e)}>
          <h2>
            <Plus size={16} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            {editingId ? 'Edit Company' : 'Add / Update Company'}
          </h2>
          <div className="form-grid mt">
            <label>
              Company name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. GSK Pakistan" required />
            </label>
            <label>
              Short code (optional)
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. GSK" />
            </label>
          </div>
          <div className="action-row">
            <button type="submit" className="btn-dark" disabled={saving}>
              {saving ? 'Saving…' : editingId ? 'Update Company' : 'Save Company'}
            </button>
            {editingId ? (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null)
                  setName('')
                  setCode('')
                }}
              >
                Cancel
              </button>
            ) : null}
          </div>
        </form>

        <div className="card">
          <div className="toolbar">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search manufacturers..." />
          </div>
          {loading ? (
            <div className="empty">Loading companies…</div>
          ) : !filtered.length ? (
            <div className="empty">No registered companies yet. Add one on the left or register a catalog brand below.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Code</th>
                    <th>Linked SKUs</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Building2 size={14} style={{ marginRight: 6, verticalAlign: '-2px', color: '#0f766e' }} />
                        <strong>{c.name}</strong>
                      </td>
                      <td>{c.code || '—'}</td>
                      <td>{skuCounts.get(c.id) ?? 0}</td>
                      <td style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="ghost-btn"
                          aria-label={`Edit ${c.name}`}
                          onClick={() => {
                            setEditingId(c.id)
                            setName(c.name)
                            setCode(c.code || '')
                          }}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className="ghost-btn"
                          aria-label={`Delete ${c.name}`}
                          onClick={() => void removeCompany(c)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {catalogBrands.length > 0 ? (
            <div className="scan-detail-section mt">
              <h3>Catalog brands not yet registered ({catalogBrands.length})</h3>
              <p className="sub">Detected from live medicines in your catalog. Click to register as a formal Company.</p>
              <div className="action-row mt">
                {catalogBrands.map((b) => (
                  <button
                    key={b.brandName}
                    type="button"
                    className="ghost-btn"
                    onClick={() => {
                      setName(b.brandName)
                    }}
                  >
                    + {b.brandName} ({b.count} SKU)
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
