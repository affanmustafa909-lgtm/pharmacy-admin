import { useMemo, useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import { calendarDaysLeft, expiryLabel, expiryState, formatExpiry } from '../lib/expiry-Status'
import { money } from '../lib/format'

export function ExpiryReportsPage() {
  const { snapshot, activeStoreId, go } = useDashboard()
  const [windowDays, setWindowDays] = useState<'expired' | '30' | '60' | '90'>('90')
  const [q, setQ] = useState('')

  const rows = useMemo(() => {
    const meds = (snapshot?.medicines ?? []).filter((m) => !activeStoreId || m.storeId === activeStoreId)
    const term = q.trim().toLowerCase()
    return meds
      .map((m) => ({
        ...m,
        state: expiryState(m.expiry),
        days: calendarDaysLeft(m.expiry),
      }))
      .filter((m) => {
        if (m.stock <= 0) return false
        if (windowDays === 'expired') return m.state === 'expired'
        const limit = Number(windowDays)
        return m.state === 'expired' || (m.days !== null && m.days <= limit)
      })
      .filter((m) => !term || `${m.name} ${m.sku} ${m.batch}`.toLowerCase().includes(term))
      .sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999))
  }, [snapshot?.medicines, activeStoreId, windowDays, q])

  function exportCsv() {
    const header = ['Name', 'SKU', 'Store', 'Batch', 'Stock', 'Price', 'Expiry', 'Status']
    const lines = rows.map((r) => [
      r.name,
      r.sku,
      r.storeName ?? '',
      r.batch,
      String(r.stock),
      String(r.price),
      formatExpiry(r.expiry),
      expiryLabel(r.expiry),
    ])
    const csv = [header, ...lines]
      .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `hera-expiry-report-${windowDays}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="erp-stack">
      <div className="erp-page-head no-print">
        <div>
          <h1 className="erp-h1">Expiry Reports</h1>
          <p className="erp-sub">
            Live expired and near-expiry medicine batches in stock across {activeStoreId ? 'this branch' : 'all branches'}.
          </p>
        </div>
        <div className="erp-topbar-right">
          <button type="button" className="erp-pill-btn" onClick={() => go('medicines')}>
            Open Medicines
          </button>
          <button type="button" className="erp-pill-btn" onClick={() => window.print()}>
            <Printer size={13} /> Print
          </button>
          <button type="button" className="btn-dark" onClick={exportCsv} disabled={!rows.length}>
            <Download size={14} /> Export CSV
          </button>
        </div>
      </div>

      <div className="card print-area">
        <div className="toolbar no-print">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search medicine, SKU, or batch..." />
          <select value={windowDays} onChange={(e) => setWindowDays(e.target.value as typeof windowDays)}>
            <option value="expired">Expired only</option>
            <option value="30">Expired &amp; ≤ 30 days</option>
            <option value="60">Expired &amp; ≤ 60 days</option>
            <option value="90">Expired &amp; ≤ 90 days</option>
          </select>
        </div>

        <p className="sub">{rows.length} batch(es) matching filter</p>

        {!rows.length ? (
          <div className="empty mt">No batches expired or expiring within this window.</div>
        ) : (
          <div className="table-wrap mt">
            <table>
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th>SKU</th>
                  <th>Branch</th>
                  <th>Batch</th>
                  <th>Stock</th>
                  <th>Value</th>
                  <th>Expiry</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.name}</strong></td>
                    <td>{r.sku}</td>
                    <td>{r.storeName ?? '—'}</td>
                    <td>{r.batch || '—'}</td>
                    <td>{r.stock}</td>
                    <td>{money(r.price * r.stock)}</td>
                    <td>{formatExpiry(r.expiry)}</td>
                    <td>
                      <span className={r.state === 'expired' ? 'tag off' : 'tag on'}>
                        {expiryLabel(r.expiry)}
                      </span>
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
