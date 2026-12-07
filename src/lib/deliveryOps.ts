import type { AdminOrder, OrderStatus } from '../types'

export function isCodOrder(order: Pick<AdminOrder, 'paymentLabel'>): boolean {
  const label = (order.paymentLabel || '').toLowerCase()
  return label.includes('cod') || label.includes('cash')
}

export function isDeliveryOrder(order: Pick<AdminOrder, 'deliveryType'>): boolean {
  return (order.deliveryType || 'standard') !== 'pickup'
}

const ASSIGNABLE_STATUSES = new Set([
  'placed',
  'preparing',
  'ready_for_pickup',
  'collected',
  'out_for_delivery',
])

export function needsRiderAssignment(order: AdminOrder): boolean {
  return isDeliveryOrder(order) && order.status === 'placed' && !order.riderId
}

export function isAssignedPlaced(order: AdminOrder): boolean {
  return isDeliveryOrder(order) && order.status === 'placed' && Boolean(order.riderId)
}

/** Admin may assign or reassign while the order is still in an active delivery state. */
export function canAssignOrReassignRider(order: AdminOrder): boolean {
  return isDeliveryOrder(order) && ASSIGNABLE_STATUSES.has(order.status)
}

export type DeliveryBoardColumn =
  | 'awaiting'
  | 'assigned'
  | 'accepted'
  | 'in_transit'
  | 'delivered'
  | 'reassign'

export function boardColumnForOrder(order: AdminOrder): DeliveryBoardColumn | null {
  if (!isDeliveryOrder(order)) return null
  if (order.status === 'cancelled') return null

  if (order.status === 'delivered') return 'delivered'
  if (order.status === 'out_for_delivery') {
    return order.riderId ? 'in_transit' : 'reassign'
  }
  if (order.status === 'preparing' || order.status === 'ready_for_pickup' || order.status === 'collected') {
    return order.riderId ? 'accepted' : 'reassign'
  }
  if (order.status === 'placed' && order.riderId) return 'assigned'
  if (order.status === 'placed' && !order.riderId) return 'awaiting'

  return null
}

export function statusBadgeClass(status: OrderStatus | string): string {
  if (status === 'delivered') return 'tag on'
  if (status === 'cancelled') return 'tag off'
  if (status === 'out_for_delivery' || status === 'preparing') return 'tag on'
  return 'tag'
}

export const BOARD_COLUMNS: { id: DeliveryBoardColumn; title: string; hint: string }[] = [
  { id: 'awaiting', title: 'Awaiting assignment', hint: 'Placed delivery orders with no rider' },
  { id: 'assigned', title: 'Assigned', hint: 'Rider assigned — waiting for confirm' },
  { id: 'accepted', title: 'Confirmed / accepted', hint: 'Rider confirmed / preparing pickup' },
  { id: 'in_transit', title: 'In transit', hint: 'Out for delivery' },
  { id: 'delivered', title: 'Delivered', hint: 'Completed deliveries' },
  { id: 'reassign', title: 'Needs attention', hint: 'Missing rider on active delivery' },
]
