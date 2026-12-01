import { useEffect, useState } from 'react'
import { formatWhen, isPickupOrder, money, orderFlowStatuses, orderLabel } from '../lib/format'
import { apiFetch } from '../services/http'
import { useDashboard } from '../context/DashboardContext'
import type { AdminOrder, OrderStatus } from '../types'

export function OrderTable({ orders, onOpen }: { orders: AdminOrder[]; onOpen: (id: string) => void }) {
  const { updateOrderStatus, assignRider } = useDashboard()
  const [ridersByStore, setRidersByStore] = useState<Record<string, { id: string; name: string; vehicle: string; active: boolean }[]>>({})
  const storeKey = [...new Set(orders.map((order) => order.pharmacyId))].sort().join(',')

  useEffect(() => {
    let cancelled = false
    const ids = storeKey ? storeKey.split(',') : []
    Promise.all(
      ids.map((id) =>
        apiFetch(`/admin/riders?storeId=${encodeURIComponent(id)}`)
          .then((data) => [id, (data as { riders: { id: string; name: string; vehicle: string; active: boolean }[] }).riders] as const)
          .catch(() => [id, []] as const),
      ),
    ).then((pairs) => {
      if (!cancelled) setRidersByStore(Object.fromEntries(pairs))
    })
    return () => {
      cancelled = true
    }
  }, [storeKey])

  if (orders.length === 0) {
    return <div className="empty">No orders match this view.</div>
  }

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Order</th>
            <th>Customer</th>
            <th>Store</th>
            <th>Items</th>
            <th>Products</th>
            <th>Delivery</th>
            <th>Total</th>
            <th>Status</th>
            <th>Rider</th>
            <th>Date</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id} onClick={() => onOpen(order.id)}>
              <td className="id-cell">{order.id}</td>
              <td>
                <strong>{order.customerName}</strong>
                <div className="mini">{order.customerPhone || order.customerEmail || order.channel}</div>
              </td>
              <td>
                <strong>{order.pharmacyName}</strong>
                <div className="mini">{order.deliveryType ?? ''}</div>
              </td>
              <td>{order.itemSummary}</td>
              <td>{money(order.productSubtotal ?? 0)}</td>
              <td>{money(order.deliveryCharge ?? 0)}</td>
              <td><strong>{money(order.total)}</strong></td>
              <td onClick={(event) => event.stopPropagation()}>
                <label className="status-edit">
                  <i className={`dot ${order.status}`} />
                  <select
                    className="select status-select"
                    value={order.status}
                    aria-label={`Status for ${order.id}`}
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
                </label>
                {(() => {
                  const info = order as typeof order & { refundAmount?: number }
                  const pay = String(order.paymentStatus ?? '')
                  if (pay !== 'refunded' && pay !== 'partially_refunded') return null
                  return (
                    <div className="mini" style={{ color: '#b45309', fontWeight: 600 }}>
                      {pay === 'refunded' ? 'Fully refunded' : 'Partially refunded'}{info.refundAmount ? ` · ${money(info.refundAmount)}` : ''}
                    </div>
                  )
                })()}
              </td>
              <td onClick={(event) => event.stopPropagation()}>
                {isPickupOrder(order) ? (
                  <span className="mini">Pickup</span>
                ) : order.status === 'delivered' || order.status === 'cancelled' ? (
                  <span>{order.riderName || '—'}</span>
                ) : (
                  <select
                    className="select status-select"
                    value={order.riderId ?? ''}
                    aria-label={`Rider for ${order.id}`}
                    onChange={(event) => {
                      const next = event.target.value || null
                      if (next === (order.riderId ?? null)) return
                      void assignRider(order.id, next)
                    }}
                  >
                    <option value="">Not assigned</option>
                    {(ridersByStore[order.pharmacyId] ?? [])
                      .filter((rider) => rider.active || rider.id === order.riderId)
                      .map((rider) => (
                        <option key={rider.id} value={rider.id}>{rider.name}</option>
                      ))}
                  </select>
                )}
              </td>
              <td>{formatWhen(order.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
