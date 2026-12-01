import { useEffect, useState } from 'react'
import { Modal } from './Modal'
import { formatWhen, isPickupOrder, money, orderFlowStatuses, orderLabel } from '../lib/format'
import { useDashboard } from '../context/DashboardContext'
import { apiFetch } from '../services/http'
import type { AdminOrder, OrderStatus } from '../types'

interface RiderOption { id: string; name: string; vehicle: string; active: boolean }

function nextActions(order: AdminOrder): { label: string; status: OrderStatus }[] {
  const pickup = isPickupOrder(order)
  switch (order.status) {
    case 'placed':
      return [
        { label: 'Start preparing', status: 'preparing' },
        { label: 'Cancel order', status: 'cancelled' },
      ]
    case 'preparing':
      return pickup
        ? [
            { label: 'Ready for pickup', status: 'ready_for_pickup' },
            { label: 'Cancel order', status: 'cancelled' },
          ]
        : [
            { label: 'Send with rider', status: 'out_for_delivery' },
            { label: 'Cancel order', status: 'cancelled' },
          ]
    case 'ready_for_pickup':
      return [{ label: 'Mark collected', status: 'collected' }]
    case 'out_for_delivery':
      return [{ label: 'Mark delivered', status: 'delivered' }]
    default:
      return []
  }
}

type RefundInfo = AdminOrder & { refundAmount?: number; refundReason?: string }

export function OrderDetail({ order, onClose }: { order: AdminOrder | null; onClose: () => void }) {
  const { updateOrderStatus, assignRider, reload, notify } = useDashboard()
  const actions = order ? nextActions(order) : []
  const [riders, setRiders] = useState<RiderOption[]>([])
  const storeId = order?.pharmacyId

  useEffect(() => {
    if (!storeId) {
      setRiders([])
      return
    }
    let cancelled = false
    apiFetch(`/admin/riders?storeId=${encodeURIComponent(storeId)}`)
      .then((data) => {
        if (!cancelled) setRiders((data as { riders: RiderOption[] }).riders)
      })
      .catch(() => {
        if (!cancelled) setRiders([])
      })
    return () => {
      cancelled = true
    }
  }, [storeId])

  const [refundAmount, setRefundAmount] = useState('')
  const [refundNote, setRefundNote] = useState('')
  const [refundReasonKey, setRefundReasonKey] = useState('')
  const [refunding, setRefunding] = useState(false)

  const info = order as RefundInfo | null
  const payment = String(info?.paymentStatus ?? '')
  const refunded = info?.refundAmount ?? 0
  const left = info ? Math.round((info.total - refunded) * 100) / 100 : 0
  const refundReasons: { key: string; label: string }[] = []
  if (info && (info.status === 'delivered' || info.status === 'collected')) refundReasons.push({ key: 'wrong_item', label: 'Wrong item' })
  if (info && info.status === 'out_for_delivery') refundReasons.push({ key: 'failed_delivery', label: 'Failed delivery' })
  const canRefund = Boolean(info) && payment !== 'refunded' && payment !== 'unpaid' && left > 0 && refundReasons.length > 0
  const reasonKey = refundReasons.some((item) => item.key === refundReasonKey) ? refundReasonKey : refundReasons[0]?.key ?? ''

  async function submitRefund() {
    if (!order) return
    const amount = Number(refundAmount)
    if (!Number.isFinite(amount) || amount <= 0) {
      notify('Enter a refund amount')
      return
    }
    if (amount > left) {
      notify(`Refund cannot be more than ${money(left)}`)
      return
    }
    setRefunding(true)
    try {
      await apiFetch(`/admin/orders/${encodeURIComponent(order.id)}/refund`, {
        method: 'POST',
        body: JSON.stringify({ reason: reasonKey, amount, note: refundNote.trim() || undefined }),
      })
      notify(amount >= left ? 'Full refund recorded' : 'Partial refund recorded')
      setRefundAmount('')
      setRefundNote('')
      await reload()
      onClose()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not refund')
    } finally {
      setRefunding(false)
    }
  }

  const riderLocked = order ? order.status === 'delivered' || order.status === 'cancelled' : true

  return (
    <Modal open={Boolean(order)} wide title={order?.id ?? 'Order'} subtitle={order ? `${order.customerName} · ${order.pharmacyName}` : undefined} onClose={onClose}>
      {order ? (
        <>
          <h4 className="detail-section">Who placed it</h4>
          <div className="profile-stat"><span>Customer</span><b>{order.customerName}</b></div>
          {order.customerEmail ? <div className="profile-stat"><span>Email</span><b>{order.customerEmail}</b></div> : null}
          {order.customerPhone ? <div className="profile-stat"><span>Phone</span><b>{order.customerPhone}</b></div> : null}
          <div className="profile-stat"><span>Channel</span><b>{order.channel}</b></div>
          <div className="profile-stat"><span>Pharmacy</span><b>{order.pharmacyName}</b></div>
          <div className="profile-stat"><span>Delivery</span><b>{order.deliveryType ? order.deliveryType : '—'}</b></div>
          <div className="profile-stat"><span>Payment</span><b>{order.paymentLabel || order.paymentStatus || '—'}</b></div>
          <div className="profile-stat"><span>Address</span><b>{order.addressLine || '—'}</b></div>
          {!isPickupOrder(order) ? (
            <div className="profile-stat">
              <span>Rider</span>
              {riderLocked ? (
                <b>{order.riderName || '—'}</b>
              ) : (
                <select
                  className="select status-select"
                  value={order.riderId ?? ''}
                  aria-label="Assign rider"
                  onChange={(event) => {
                    const next = event.target.value || null
                    if (next === (order.riderId ?? null)) return
                    void assignRider(order.id, next)
                  }}
                >
                  <option value="">Not assigned</option>
                  {riders
                    .filter((rider) => rider.active || rider.id === order.riderId)
                    .map((rider) => (
                      <option key={rider.id} value={rider.id}>
                        {rider.name} · {rider.vehicle}{rider.active ? '' : ' (off duty)'}
                      </option>
                    ))}
                </select>
              )}
            </div>
          ) : null}
          <div className="profile-stat">
            <span>Status</span>
            <select
              className="select status-select"
              value={order.status}
              aria-label="Order status"
              onChange={(event) => {
                const next = event.target.value as OrderStatus
                if (next === order.status) return
                void updateOrderStatus(order.id, next)
              }}
            >
              {orderFlowStatuses(order).map((status) => (
                <option key={status} value={status}>{orderLabel(status)}</option>
              ))}
            </select>
          </div>
          {payment === 'refunded' || payment === 'partially_refunded' ? (
            <div className="profile-stat"><span>Payment status</span><b style={{ color: '#b45309' }}>{payment === 'refunded' ? 'Fully refunded' : 'Partially refunded'}</b></div>
          ) : null}
          <div className="profile-stat"><span>Placed</span><b>{formatWhen(order.createdAt)}</b></div>

          <h4 className="detail-section">What was ordered</h4>
          {order.items && order.items.length > 0 ? (
            <div className="table-wrap">
              <table className="table-static">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>SKU</th>
                    <th>Qty</th>
                    <th>Unit</th>
                    <th>Line</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item) => (
                    <tr key={`${item.sku}-${item.name}`}>
                      <td><strong>{item.name}</strong></td>
                      <td>{item.sku}</td>
                      <td>{item.quantity}</td>
                      <td>{money(item.unitPrice)}</td>
                      <td>{money(item.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="profile-stat"><span>Items</span><b>{order.itemSummary}</b></div>
          )}

          <h4 className="detail-section">Charges</h4>
          <div className="profile-stat"><span>Products</span><b>{money(order.productSubtotal ?? 0)}</b></div>
          <div className="profile-stat"><span>Delivery charge</span><b>{money(order.deliveryCharge ?? 0)}</b></div>
          <div className="profile-stat"><span>Service charge</span><b>{money(order.serviceCharge ?? 0)}</b></div>
          {(order.bfpCharge ?? 0) > 0 ? <div className="profile-stat"><span>BFP</span><b>{money(order.bfpCharge ?? 0)}</b></div> : null}
          {order.charges?.filter((charge) => charge.amount > 0).map((charge) => (
            <div className="profile-stat" key={`${charge.kind}-${charge.label}`}>
              <span>{charge.label}{charge.mode === 'PERCENT' ? ` (${charge.rate}%)` : ''}</span>
              <b>{money(charge.amount)}</b>
            </div>
          ))}
          {(((order as AdminOrder & { discount?: number }).discount) ?? 0) > 0 ? (
            <div className="profile-stat"><span>Promo discount</span><b>-{money((order as AdminOrder & { discount?: number }).discount ?? 0)}</b></div>
          ) : null}
          <div className="profile-stat"><span>Final total</span><b>{money(order.total)}</b></div>

          {refunded > 0 || payment === 'refunded' || payment === 'partially_refunded' ? (
            <>
              <h4 className="detail-section">Refund</h4>
              <div className="profile-stat"><span>Payment</span><b>{payment === 'refunded' ? 'Fully refunded' : payment === 'partially_refunded' ? 'Partially refunded' : payment}</b></div>
              <div className="profile-stat"><span>Refunded</span><b>{money(refunded)} of {money(info?.total ?? 0)}</b></div>
              {info?.refundReason ? <div className="profile-stat"><span>Refund note</span><b>{info.refundReason}</b></div> : null}
            </>
          ) : null}

          {canRefund ? (
            <>
              <h4 className="detail-section">Refund / return</h4>
              <p className="sub">
                {reasonKey === 'failed_delivery'
                  ? 'Delivery failed: the order is cancelled, stock is put back, and the money is refunded.'
                  : 'Wrong medicine given: the order stays delivered and the money is refunded.'}
                {' '}You can refund part or all of {money(left)}.
              </p>
              <label className="field">Reason
                <select value={reasonKey} onChange={(event) => setRefundReasonKey(event.target.value)}>
                  {refundReasons.map((item) => (
                    <option key={item.key} value={item.key}>{item.label}</option>
                  ))}
                </select>
              </label>
              <label className="field">Refund amount (max {money(left)})
                <input inputMode="decimal" value={refundAmount} onChange={(event) => setRefundAmount(event.target.value)} placeholder="0.00" />
              </label>
              <div className="btn-row">
                <button className="btn-soft" type="button" onClick={() => setRefundAmount(String(left))}>Full refund ({money(left)})</button>
                <button className="btn-soft" type="button" onClick={() => setRefundAmount(String(Math.round(left * 50) / 100))}>Half</button>
              </div>
              <label className="field">Note (payment note)
                <input value={refundNote} onChange={(event) => setRefundNote(event.target.value)} placeholder="e.g. Customer received Panadol instead of Brufen" />
              </label>
              <div className="modal-actions">
                <button className="btn-dark" type="button" disabled={refunding} onClick={() => void submitRefund()}>
                  {refunding ? 'Saving…' : 'Refund'}
                </button>
              </div>
            </>
          ) : null}

          <div className="modal-actions">
            {actions.length === 0 ? <span className="muted">No further actions.</span> : null}
            {actions.map((action) => (
              <button
                key={action.status}
                className={action.status === 'cancelled' ? 'btn-soft' : 'btn-dark'}
                type="button"
                onClick={() => {
                  void updateOrderStatus(order.id, action.status).then((ok) => {
                    if (ok) onClose()
                  })
                }}
              >
                {action.label}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </Modal>
  )
}