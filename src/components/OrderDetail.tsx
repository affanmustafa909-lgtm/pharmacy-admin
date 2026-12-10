import { useEffect, useState } from 'react'
import { Modal } from './Modal'
import { formatWhen, isPickupOrder, money, orderFlowStatuses, orderLabel } from '../lib/format'
import { useDashboard } from '../context/DashboardContext'
import { apiFetch } from '../services/http'
import type { AdminOrder, OrderStatus } from '../types'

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

type RiderOption = {
  id: string
  name: string
  active: boolean
  approvalStatus?: string
  vehicle?: string
}

function isCodOrder(order: AdminOrder) {
  const label = String(order.paymentLabel ?? '').trim().toLowerCase()
  return label === 'cash on delivery' || label === 'cod' || label === 'cash'
}

export function OrderDetail({ order, onClose }: { order: AdminOrder | null; onClose: () => void }) {
  const { updateOrderStatus, assignOrderRider, notify } = useDashboard()
  const actions = order ? nextActions(order) : []
  const [riders, setRiders] = useState<RiderOption[]>([])
  const [selectedRiderId, setSelectedRiderId] = useState('')
  const [assigning, setAssigning] = useState(false)

  useEffect(() => {
    setSelectedRiderId('')
    setRiders([])
    if (!order?.pharmacyId || isPickupOrder(order) || order.status !== 'placed') return
    let cancelled = false
    void apiFetch(`/admin/riders?storeId=${encodeURIComponent(order.pharmacyId)}`)
      .then((payload) => {
        if (cancelled) return
        const list = ((payload as { riders?: RiderOption[] }).riders || []).filter(
          (rider) => rider.active && (rider.approvalStatus ? rider.approvalStatus === 'approved' : true),
        )
        setRiders(list)
      })
      .catch(() => {
        if (!cancelled) notify('Could not load riders for this pharmacy')
      })
    return () => {
      cancelled = true
    }
  }, [order?.id, order?.pharmacyId, order?.status, order?.deliveryType, notify])

  const canAssign =
    order &&
    !isPickupOrder(order) &&
    (order.status === 'placed' ||
      order.status === 'preparing' ||
      order.status === 'out_for_delivery') &&
    riders.length > 0

  return (
    <Modal
      open={Boolean(order)}
      wide
      title={order?.id ?? 'Order'}
      subtitle={order ? `${order.customerName} · ${order.pharmacyName}` : undefined}
      onClose={onClose}
    >
      {order ? (
        <>
          <div className="order-detail-strip">
            <div className="order-detail-kpi">
              <span>Products</span>
              <b>{money(order.productSubtotal ?? 0)}</b>
            </div>
            <div className="order-detail-kpi">
              <span>
                Delivery
                {order.deliveryDistanceKm != null ? ` (${order.deliveryDistanceKm.toFixed(1)} km)` : ''}
              </span>
              <b>{money(order.deliveryCharge ?? 0)}</b>
            </div>
            <div className="order-detail-kpi">
              <span>Service / Promo</span>
              <b>
                {(order.discount ?? 0) > 0
                  ? `-${money(order.discount ?? 0)}`
                  : money((order.serviceCharge ?? 0) + (order.bfpCharge ?? 0))}
              </b>
            </div>
            <div className="order-detail-kpi is-total">
              <span>Final Total</span>
              <b>{money(order.total)}</b>
            </div>
          </div>

          <div className="order-detail-grid">
            <div>
              <h4 className="detail-section">Customer & Delivery</h4>
              <div className="profile-stat"><span>Customer</span><b>{order.customerName}</b></div>
              {order.customerEmail ? <div className="profile-stat"><span>Email</span><b>{order.customerEmail}</b></div> : null}
              {order.customerPhone ? <div className="profile-stat"><span>Phone</span><b>{order.customerPhone}</b></div> : null}
              <div className="profile-stat"><span>Channel</span><b>{order.channel}</b></div>
              <div className="profile-stat"><span>Pharmacy</span><b>{order.pharmacyName}</b></div>
              <div className="profile-stat">
                <span>Delivery</span>
                <b>
                  {order.deliveryType || '—'}
                  {order.deliveryDistanceKm != null ? ` · ${order.deliveryDistanceKm.toFixed(1)} km` : ''}
                </b>
              </div>
              <div className="profile-stat">
                <span>Rider</span>
                <b>{order.riderName || (isPickupOrder(order) ? 'N/A (pickup)' : 'Unassigned')}</b>
              </div>
              <div className="profile-stat">
                <span>Payment</span>
                <b>
                  {order.paymentLabel || order.paymentStatus || '—'}
                  {order.paymentStatus ? ` · ${order.paymentStatus}` : ''}
                </b>
              </div>
              {isCodOrder(order) ? (
                <>
                  <div className="profile-stat">
                    <span>COD expected</span>
                    <b>{money(order.codExpectedAmount ?? order.total)}</b>
                  </div>
                  <div className="profile-stat">
                    <span>COD collected</span>
                    <b>
                      {order.codCollectedAmount != null
                        ? `${money(order.codCollectedAmount)}${order.codCollectedAt ? ` · ${formatWhen(order.codCollectedAt)}` : ''}`
                        : 'Not collected'}
                    </b>
                  </div>
                  {order.codCollectionNote ? (
                    <div className="profile-stat"><span>COD note</span><b className="detail-wrap">{order.codCollectionNote}</b></div>
                  ) : null}
                </>
              ) : null}
              {order.transactionId ? (
                <div className="profile-stat"><span>Transaction</span><b>{order.transactionId}</b></div>
              ) : null}
              {order.cardBrand || order.cardLast4 ? (
                <div className="profile-stat">
                  <span>Card</span>
                  <b>
                    {order.cardBrand || 'Card'}
                    {order.cardLast4 ? ` •••• ${order.cardLast4}` : ''}
                  </b>
                </div>
              ) : null}
              {order.paidAt ? (
                <div className="profile-stat"><span>Paid at</span><b>{formatWhen(order.paidAt)}</b></div>
              ) : null}
              <div className="profile-stat"><span>Address</span><b className="detail-wrap">{order.addressLine || '—'}</b></div>
              {order.prescriptionNumber ? (
                <div className="profile-stat"><span>Prescription</span><b>{order.prescriptionNumber}</b></div>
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
              <div className="profile-stat"><span>Placed</span><b>{formatWhen(order.createdAt)}</b></div>
            </div>

            <div>
              <h4 className="detail-section">Ordered Items</h4>
              {order.items && order.items.length > 0 ? (
                <div className="table-wrap">
                  <table className="table-static">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Qty</th>
                        <th className="num-col">Unit</th>
                        <th className="num-col">Price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {order.items.map((item) => (
                        <tr key={`${item.sku}-${item.name}`}>
                          <td>
                            <strong>{item.name}</strong>
                            <div className="mini">{item.sku}</div>
                          </td>
                          <td>{item.quantity}</td>
                          <td className="num-col">{money(item.unitPrice)}</td>
                          <td className="num-col"><strong>{money(item.lineTotal)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="profile-stat"><span>Items</span><b>{order.itemSummary}</b></div>
              )}

              <h4 className="detail-section">Price & Charge Breakdown</h4>
              <div className="profile-stat"><span>Products subtotal</span><b>{money(order.productSubtotal ?? 0)}</b></div>
              <div className="profile-stat">
                <span>
                  Delivery charge
                  {order.deliveryDistanceKm != null ? ` (${order.deliveryDistanceKm.toFixed(1)} km)` : ''}
                </span>
                <b>{money(order.deliveryCharge ?? 0)}</b>
              </div>
              <div className="profile-stat"><span>Service charge</span><b>{money(order.serviceCharge ?? 0)}</b></div>
              {(order.bfpCharge ?? 0) > 0 ? (
                <div className="profile-stat"><span>BFP</span><b>{money(order.bfpCharge ?? 0)}</b></div>
              ) : null}
              {(order.discount ?? 0) > 0 ? (
                <div className="profile-stat"><span>Promo discount</span><b>-{money(order.discount ?? 0)}</b></div>
              ) : null}
              {order.charges?.filter((charge) => charge.amount > 0).map((charge) => (
                <div className="profile-stat" key={`${charge.kind}-${charge.label}`}>
                  <span>{charge.label}{charge.mode === 'PERCENT' ? ` (${charge.rate}%)` : ''}</span>
                  <b>{money(charge.amount)}</b>
                </div>
              ))}
              <div className="profile-stat order-final-row"><span>Final total</span><b>{money(order.total)}</b></div>

              {order.activities && order.activities.length > 0 ? (
                <>
                  <h4 className="detail-section">Activity / rejection history</h4>
                  <div className="table-wrap">
                    <table className="table-static">
                      <thead>
                        <tr>
                          <th>Event</th>
                          <th>Detail</th>
                          <th>When</th>
                        </tr>
                      </thead>
                      <tbody>
                        {order.activities.map((activity) => (
                          <tr key={activity.id}>
                            <td>
                              <strong>{activity.label}</strong>
                              <div className="mini">{activity.actor || '—'}</div>
                            </td>
                            <td>{activity.detail || '—'}</td>
                            <td>{formatWhen(activity.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}
            </div>
          </div>

          {canAssign ? (
            <div className="modal-actions" style={{ marginBottom: 12 }}>
              <label className="search" style={{ flex: 1 }}>
                <span className="sr-only">Assign rider</span>
                <select
                  className="select"
                  value={selectedRiderId}
                  onChange={(event) => setSelectedRiderId(event.target.value)}
                  aria-label="Assign rider"
                >
                  <option value="">
                    {order.riderName ? `Reassign (current: ${order.riderName})` : 'Select rider to assign'}
                  </option>
                  {riders.map((rider) => (
                    <option key={rider.id} value={rider.id}>
                      {rider.name}
                      {rider.vehicle ? ` · ${rider.vehicle}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="btn-dark"
                type="button"
                disabled={!selectedRiderId || assigning}
                onClick={() => {
                  if (!selectedRiderId) return
                  setAssigning(true)
                  void assignOrderRider(order.id, selectedRiderId)
                    .then((ok) => {
                      if (ok) onClose()
                    })
                    .finally(() => setAssigning(false))
                }}
              >
                {assigning ? 'Assigning…' : order.riderId ? 'Reassign rider' : 'Assign rider'}
              </button>
            </div>
          ) : null}

          <div className="modal-actions">
            {actions.length === 0 ? (
              <span className="muted">
                {order.status === 'collected'
                  ? 'Pickup complete — no further desk actions.'
                  : order.status === 'delivered'
                    ? 'Delivery complete — no further desk actions.'
                    : order.status === 'cancelled'
                      ? 'Order cancelled — no further desk actions.'
                      : 'No further actions for this status.'}
              </span>
            ) : null}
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
