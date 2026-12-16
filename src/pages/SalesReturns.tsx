import { useCallback, useEffect, useMemo, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import { formatWhen, money } from '../lib/format'
import { apiFetch } from '../services/http'

interface ReturnRecord {
  id: string
  returnNumber: string
  orderNumber: string
  storeId: string
  reason: string
  refundAmount: number
  restocked: boolean
  items: Array<{ name: string; sku: string; quantity: number; lineTotal: number }>
  createdAt: string
}

export function SalesReturnsPage() {
  const { snapshot, activeStoreId, reload, notify } = useDashboard()
  const stores = snapshot?.pharmacies ?? []
  const [storeId, setStoreId] = useState(activeStoreId || '')
  const effectiveStoreId = activeStoreId || storeId

  const eligibleOrders = useMemo(
    () =>
      (snapshot?.orders ?? []).filter(
        (o) =>
          o.status !== 'cancelled' &&
          (!effectiveStoreId || o.pharmacyId === effectiveStoreId) &&
          (o.items?.length ?? 0) > 0,
      ),
    [snapshot?.orders, effectiveStoreId],
  )

  const [orderNumber, setOrderNumber] = useState(eligibleOrders[0]?.id ?? '')
  const selectedOrder = eligibleOrders.find((o) => o.id === orderNumber) ?? eligibleOrders[0] ?? null
  const [qtyBySku, setQtyBySku] = useState<Record<string, number>>({})
  const [reason, setReason] = useState('')
  const [restock, setRestock] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [returns, setReturns] = useState<ReturnRecord[]>([])
  const [loading, setLoading] = useState(true)

  const loadReturns = useCallback(async () => {
    setLoading(true)
    try {
      const qs = effectiveStoreId ? `?storeId=${encodeURIComponent(effectiveStoreId)}` : ''
      const res = (await apiFetch(`/admin/erp/returns${qs}`)) as { items: ReturnRecord[] }
      setReturns(res.items)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load sales returns')
    } finally {
      setLoading(false)
    }
  }, [effectiveStoreId, notify])

  useEffect(() => {
    void loadReturns()
  }, [loadReturns])

  const alreadyReturnedByName = useMemo(() => {
    const map = new Map<string, number>()
    if (!selectedOrder) return map
    for (const r of returns) {
      if (r.orderNumber !== selectedOrder.id) continue
      for (const item of r.items ?? []) {
        map.set(item.name, (map.get(item.name) ?? 0) + Number(item.quantity || 0))
      }
    }
    return map
  }, [returns, selectedOrder])

  const { previewRefund, selectedUnits } = useMemo(() => {
    if (!selectedOrder) return { previewRefund: 0, selectedUnits: 0 }
    let total = 0
    let units = 0
    for (const item of selectedOrder.items ?? []) {
      const qty = qtyBySku[item.name] ?? 0
      if (qty > 0) {
        units += qty
        total += qty * Number(item.unitPrice || 0)
      }
    }
    return { previewRefund: Math.round(total * 100) / 100, selectedUnits: units }
  }, [selectedOrder, qtyBySku])

  useEffect(() => {
    setQtyBySku({})
  }, [selectedOrder?.id])

  async function submitReturn(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedOrder) return
    if (!reason.trim()) {
      notify('Enter a return reason')
      return
    }
    // Map selected order items by matching productId in snapshot.medicines for the same store + name/sku
    const meds = (snapshot?.medicines ?? []).filter((m) => m.storeId === selectedOrder.pharmacyId)
    const lines = (selectedOrder.items ?? [])
      .map((item) => {
        const qty = qtyBySku[item.name] ?? 0
        if (qty <= 0) return null
        const matched = meds.find((m) => m.name === item.name)
        if (!matched) return null
        return { productId: matched.id, quantity: qty }
      })
      .filter((x): x is { productId: string; quantity: number } => Boolean(x))

    if (!lines.length) {
      notify('Enter a return quantity (> 0) for at least one item')
      return
    }

    setSubmitting(true)
    try {
      const res = (await apiFetch('/admin/erp/returns', {
        method: 'POST',
        body: JSON.stringify({
          orderNumber: selectedOrder.id,
          reason: reason.trim(),
          restock,
          items: lines,
        }),
      })) as { item: ReturnRecord }
      notify(`Processed ${res.item.returnNumber} (${money(res.item.refundAmount)})`)
      setReason('')
      setQtyBySku({})
      await Promise.all([loadReturns(), reload()])
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not process sales return')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="erp-stack">
      <div className="erp-page-head">
        <div>
          <h1 className="erp-h1">Sales Returns</h1>
          <p className="erp-sub">Process partial or full item returns with automatic inventory restocking.</p>
        </div>
        {!activeStoreId ? (
          <select className="select" value={storeId} onChange={(e) => setStoreId(e.target.value)} aria-label="Branch">
            <option value="">All branches</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        ) : null}
      </div>

      <div className="split-panel">
        <form className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} onSubmit={(e) => void submitReturn(e)}>
          <h2>
            <RotateCcw size={16} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            New Item Return
          </h2>
          <label>
            Select order
            <select value={selectedOrder?.id ?? ''} onChange={(e) => setOrderNumber(e.target.value)}>
              {eligibleOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.id} · {o.customerName} · {money(o.total)}
                </option>
              ))}
            </select>
          </label>

          {selectedOrder ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Returnable</th>
                    <th>Unit Price</th>
                    <th>Return Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {(selectedOrder.items ?? []).map((item) => {
                    const returned = alreadyReturnedByName.get(item.name) ?? 0
                    const remaining = Math.max(0, item.quantity - returned)
                    return (
                      <tr key={item.name}>
                        <td><strong>{item.name}</strong></td>
                        <td>
                          {remaining} / {item.quantity}
                        </td>
                        <td>{money(item.unitPrice)}</td>
                        <td>
                          <input
                            type="number"
                            min={0}
                            max={item.quantity}
                            value={qtyBySku[item.name] ?? 0}
                            onChange={(e) => {
                              const v = Math.max(0, Math.min(item.quantity, Number(e.target.value) || 0))
                              setQtyBySku((prev) => ({ ...prev, [item.name]: v }))
                            }}
                            style={{ width: 68 }}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">No eligible orders available.</div>
          )}

          <label>
            Return reason
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Wrong strength / damaged strip" required />
          </label>
          <label style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} style={{ width: 'auto', flexShrink: 0 }} />
            <span>Restock returned units back into branch inventory</span>
          </label>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '10px 12px',
              borderRadius: 8,
              background: 'var(--bg-subtle, #f8fafc)',
              border: '1px solid var(--border, #e2e8f0)',
              fontSize: 13,
            }}
          >
            <span>Estimated Refund ({selectedUnits} unit{selectedUnits === 1 ? '' : 's'})</span>
            <strong>{money(previewRefund)}</strong>
          </div>
          <button type="submit" className="btn-dark" style={{ alignSelf: 'flex-start' }} disabled={submitting || !selectedOrder}>
            {submitting ? 'Processing…' : 'Process Sales Return'}
          </button>
        </form>

        <div className="card">
          <h2>Recent Sales Returns</h2>
          {loading ? (
            <div className="empty mt">Loading returns…</div>
          ) : !returns.length ? (
            <div className="empty mt">No sales returns recorded yet.</div>
          ) : (
            <div className="table-wrap mt">
              <table>
                <thead>
                  <tr>
                    <th>Return #</th>
                    <th>Order</th>
                    <th>Items</th>
                    <th>Refund</th>
                    <th>Restocked</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {returns.map((r) => (
                    <tr key={r.id}>
                      <td><strong>{r.returnNumber}</strong></td>
                      <td>{r.orderNumber}</td>
                      <td>
                        {r.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}
                        <div className="sub">{r.reason}</div>
                      </td>
                      <td><strong>{money(r.refundAmount)}</strong></td>
                      <td>
                        <span className={r.restocked ? 'erp-badge erp-badge-green' : 'erp-badge erp-badge-slate'}>
                          {r.restocked ? 'Yes' : 'No'}
                        </span>
                      </td>
                      <td>{formatWhen(r.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
