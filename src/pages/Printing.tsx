import { useMemo, useState } from 'react'
import { Printer } from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import { formatWhen, money, orderLabel } from '../lib/format'

export function PrintingPage() {
  const { snapshot, activeStoreId } = useDashboard()
  const [q, setQ] = useState('')

  const orders = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (snapshot?.orders ?? [])
      .filter((o) => !activeStoreId || o.pharmacyId === activeStoreId)
      .filter((o) => !term || `${o.id} ${o.customerName} ${o.pharmacyName}`.toLowerCase().includes(term))
  }, [snapshot?.orders, activeStoreId, q])

  const [selectedId, setSelectedId] = useState<string>(orders[0]?.id ?? '')
  const selected = orders.find((o) => o.id === selectedId) ?? orders[0] ?? null

  return (
    <div className="erp-stack">
      <div className="erp-page-head no-print">
        <div>
          <h1 className="erp-h1">Receipt &amp; Invoice Printing</h1>
          <p className="erp-sub">Select any retail or POS order to preview and print a clean receipt.</p>
        </div>
        {selected ? (
          <button type="button" className="btn-dark" onClick={() => window.print()}>
            <Printer size={14} /> Print Selected Receipt
          </button>
        ) : null}
      </div>

      <div className="split-panel">
        <div className="card no-print">
          <div className="toolbar">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search order ID or customer..." />
          </div>
          <div className="list">
            {orders.slice(0, 25).map((o) => (
              <button
                key={o.id}
                type="button"
                className={selected?.id === o.id ? 'list-row on' : 'list-row'}
                onClick={() => setSelectedId(o.id)}
              >
                <div className="scan-row-head">
                  <strong>{o.id}</strong>
                  <span className="erp-badge erp-badge-slate">{orderLabel(o.status)}</span>
                </div>
                <span className="sub">
                  {o.customerName} · {money(o.total)} · {o.pharmacyName}
                </span>
              </button>
            ))}
            {!orders.length ? <div className="empty">No orders found.</div> : null}
          </div>
        </div>

        <div className="card print-area">
          {selected ? (
            <div style={{ maxWidth: 460, margin: '0 auto' }}>
              <div style={{ textAlign: 'center', borderBottom: '1px dashed var(--line)', paddingBottom: 12 }}>
                <h2 style={{ margin: 0 }}>Hera Pharmacy</h2>
                <div className="sub">{selected.pharmacyName}</div>
                <div className="sub">Receipt #{selected.id} · {formatWhen(selected.createdAt)}</div>
              </div>
              <div style={{ padding: '12px 0', borderBottom: '1px dashed var(--line)' }}>
                <div><strong>Customer:</strong> {selected.customerName}</div>
                <div className="sub"><strong>Payment:</strong> {selected.paymentLabel} ({selected.paymentStatus})</div>
                <div className="sub"><strong>Delivery:</strong> {selected.deliveryType}</div>
              </div>
              <div className="table-wrap mt">
                <table>
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Qty</th>
                      <th>Price</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selected.items ?? []).map((item, idx) => (
                      <tr key={`${item.name}-${idx}`}>
                        <td>{item.name}</td>
                        <td>{item.quantity}</td>
                        <td>{money(item.unitPrice)}</td>
                        <td>{money(item.unitPrice * item.quantity)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="block-head mt" style={{ paddingTop: 10, borderTop: '1px dashed var(--line)' }}>
                <strong>Total Paid</strong>
                <strong style={{ fontSize: 18 }}>{money(selected.total)}</strong>
              </div>
            </div>
          ) : (
            <div className="empty">Select an order to preview its printable receipt.</div>
          )}
        </div>
      </div>
    </div>
  )
}
