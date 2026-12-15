import type { AdminOrder, OrderStatus, PrescriptionStatus } from '../types'
import { formatAppMoney, formatCompactMoney } from './currency'

export function isPickupOrder(order: Pick<AdminOrder, 'deliveryType'>) {
  const type = (order.deliveryType ?? '').toLowerCase().trim()
  // Exact delivery-type check only — do not match status words like "collected".
  return type === 'pickup'
}

export function orderFlowStatuses(order: Pick<AdminOrder, 'deliveryType'>): OrderStatus[] {
  const base: OrderStatus[] = ['placed', 'preparing']
  if (isPickupOrder(order)) {
    return [...base, 'ready_for_pickup', 'collected', 'cancelled']
  }
  return [...base, 'out_for_delivery', 'delivered', 'cancelled']
}

export function money(amount: number, digits = 2) {
  return formatAppMoney(amount, digits)
}

export function formatActivityDetail(detail?: string | null) {
  if (!detail) return '—'
  return detail.replace(/\$\s*([0-9]+(?:\.[0-9]{1,2})?)/g, (_m, num) => {
    const parsed = Number(num)
    return Number.isFinite(parsed) ? money(parsed) : _m
  })
}

export function compactMoney(amount: number) {
  return formatCompactMoney(amount)
}

export function formatWhen(iso: string) {
  const date = new Date(iso)
  const day = date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
  const time = date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  })
  return `${day}, ${time}`
}

export function greeting(firstName: string) {
  const hour = new Date().getHours()
  const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  return `${part}, ${firstName}`
}

export function orderLabel(status: OrderStatus | string) {
  const labels: Record<string, string> = {
    placed: 'Placed',
    preparing: 'Preparing',
    ready_for_pickup: 'Ready for pickup',
    collected: 'Collected',
    out_for_delivery: 'On the way',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
  }
  return labels[status] ?? status
}

export function storeStatusLabel(status?: string) {
  switch (status) {
    case 'draft':
      return 'Draft'
    case 'active':
      return 'Active'
    case 'paused':
      return 'Paused'
    case 'archived':
      return 'Archived'
    default:
      return status ? status : 'Active'
  }
}

export function deskRoleLabel(role: string) {
  switch (role) {
    case 'OWNER':
      return 'Main Owner'
    case 'STORE_MANAGER':
    case 'MANAGER':
      return 'Store Manager'
    case 'PHARMACIST':
      return 'Pharmacist'
    case 'ORDER_STAFF':
    case 'STAFF':
      return 'Order Staff'
    default:
      return role
  }
}

export function rxLabel(status: PrescriptionStatus) {
  const labels: Record<PrescriptionStatus, string> = {
    pending: 'Pending Review',
    needs_clearer_photo: 'Needs Clearer Photo',
    approved: 'Available',
    dispensed: 'Resolved',
    rejected: 'Unavailable',
  }
  return labels[status]
}

export function deltaText(value: number | null | undefined) {
  if (value === null) return 'New'
  if (value === undefined || !Number.isFinite(value)) return 'N/A'
  if (value === 0) return '0.0%'
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(1)}%`
}

export function uid(prefix: string) {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`
}
