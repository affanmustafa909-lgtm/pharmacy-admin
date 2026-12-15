import { useMemo, useState } from 'react'
import { FileText, ScanLine, ShieldCheck } from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import { formatExpiry } from '../lib/expiry-Status'
import { money } from '../lib/format'

export function ControlledDrugsPage() {
  const { snapshot, activeStoreId, go } = useDashboard()
  const [q, setQ] = useState('')

  const rxMeds = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (snapshot?.medicines ?? [])
      .filter((m) => m.rxRequired && (!activeStoreId || m.storeId === activeStoreId))
      .filter((m) => !term || `${m.name} ${m.brand} ${m.genericName ?? ''} ${m.sku}`.toLowerCase().includes(term))
  }, [snapshot?.medicines, activeStoreId, q])

  const pendingRxCount = snapshot?.dashboardCounts?.pendingRx ?? 0

  return (
    <div className="erp-stack">
      <div className="erp-page-head">
        <div>
          <h1 className="erp-h1">Controlled &amp; Rx Medicines</h1>
          <p className="erp-sub">
            Prescription-required catalog items requiring pharmacist verification before dispensing.
          </p>
        </div>
        <div className="erp-topbar-right">
          <button type="button" className="erp-pill-btn" onClick={() => go('prescriptions')}>
            <FileText size={13} /> Prescriptions ({pendingRxCount} pending)
          </button>
          <button type="button" className="btn-dark" onClick={() => go('scanner')}>
            <ScanLine size={14} /> Open Scanner Verification
          </button>
        </div>
      </div>

      <div className="card">
        <div className="toolbar">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Rx / controlled medicines..." />
        </div>
        {!rxMeds.length ? (
          <div className="empty mt">No prescription-required medicines found in this branch.</div>
        ) : (
          <div className="table-wrap mt">
            <table>
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th>Generic / Brand</th>
                  <th>SKU</th>
                  <th>Branch</th>
                  <th>Stock</th>
                  <th>Price</th>
                  <th>Expiry</th>
                  <th>Control</th>
                </tr>
              </thead>
              <tbody>
                {rxMeds.map((m) => (
                  <tr key={m.id}>
                    <td><strong>{m.name}</strong></td>
                    <td>{m.genericName || m.brand || '—'}</td>
                    <td>{m.sku}</td>
                    <td>{m.storeName ?? '—'}</td>
                    <td>{m.stock}</td>
                    <td>{money(m.price)}</td>
                    <td>{formatExpiry(m.expiry)}</td>
                    <td>
                      <span className="erp-badge erp-badge-amber">
                        <ShieldCheck size={12} /> Rx Required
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
