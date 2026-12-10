import { apiFetch } from './http'

export type RiderApprovalStatus = 'pending' | 'approved' | 'rejected'

export type AdminRider = {
  id: string
  name: string
  phone: string
  vehicle: string
  notes: string
  active: boolean
  isPrimary?: boolean
  email?: string
  approvalStatus: RiderApprovalStatus
  idDocumentUrl?: string
  licenseDocumentUrl?: string
  vehicleDocumentUrl?: string
  preferredStoreName?: string | null
  storeName?: string | null
  storeId?: string | null
  rejectedReason?: string
  reviewedAt?: string | null
  createdAt?: string
  lastLat?: number | null
  lastLng?: number | null
  lastLocationAt?: string | null
  currentOrderNumber?: string | null
  currentOrderStatus?: string | null
  currentOrderAddress?: string | null
  isDelivering?: boolean
}

export type RiderOrderHistoryItem = {
  number: string
  status: string
  total: number
  paymentLabel: string
  paymentStatus: string
  addressLine: string
  deliveryType: string
  createdAt: string
  customerName: string
  customerPhone: string
  storeName: string
  storeId: string
  codExpectedAmount: number | null
  codCollectedAmount: number | null
  codCollectedAt: string | null
  codCollectionNote: string
  activities: { label: string; detail: string; actor: string; createdAt: string }[]
}

export async function listAdminRiders(params: {
  status?: RiderApprovalStatus | 'all'
  storeId?: string
  pending?: boolean
}) {
  const query = new URLSearchParams()
  if (params.pending) query.set('pending', '1')
  else if (params.status) query.set('status', params.status)
  if (params.storeId) query.set('storeId', params.storeId)
  const payload = (await apiFetch(`/admin/riders?${query.toString()}`)) as { riders: AdminRider[] }
  return payload.riders ?? []
}

export async function getAdminRiderDetail(id: string) {
  return apiFetch(`/admin/riders/${encodeURIComponent(id)}`) as Promise<{
    rider: AdminRider
    orders: RiderOrderHistoryItem[]
  }>
}

export async function createAdminRider(input: {
  storeId: string
  name: string
  phone?: string
  vehicle?: string
  notes?: string
  email?: string
  password?: string
  requireApproval?: boolean
  isPrimary?: boolean
}) {
  return apiFetch('/admin/riders', {
    method: 'POST',
    body: JSON.stringify(input),
  }) as Promise<AdminRider>
}

export async function approveAdminRider(id: string, storeId: string, isPrimary = false) {
  return apiFetch(`/admin/riders/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
    body: JSON.stringify({ storeId, isPrimary }),
  })
}

export async function rejectAdminRider(id: string, reason: string) {
  return apiFetch(`/admin/riders/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

export async function patchAdminRider(id: string, body: { active?: boolean }) {
  return apiFetch(`/admin/riders/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export type DeliveryExceptionRow = {
  id: string
  orderNumber: string
  orderStatus: string
  storeId: string
  riderId: string | null
  reportedRiderId?: string | null
  riderName: string
  customerName: string
  customerPhone: string
  addressLine: string
  detail: string
  actor: string
  createdAt: string
  resolution?: {
    status: string
    reason: string
    actor: string
    resolvedAt: string
  } | null
}

export async function listDeliveryExceptions(storeId?: string) {
  const query = new URLSearchParams()
  if (storeId) query.set('storeId', storeId)
  const qs = query.toString()
  const payload = (await apiFetch(
    `/admin/delivery-exceptions${qs ? `?${qs}` : ''}`,
  )) as { exceptions: DeliveryExceptionRow[] }
  return payload.exceptions ?? []
}

export async function acknowledgeDeliveryException(
  orderNumber: string,
  note: string,
  exceptionId?: string,
) {
  return apiFetch(`/admin/orders/${encodeURIComponent(orderNumber)}/acknowledge-exception`, {
    method: 'POST',
    body: JSON.stringify({ note, exceptionId }),
  }) as Promise<{
    ok: boolean
    orderNumber: string
    orderStatus: string
    resolution: {
      id: string
      status: string
      reason: string
      actor: string
      resolvedAt: string
    }
  }>
}

export type CodSubmissionRow = {
  id: string
  reference: string
  riderId: string
  riderName: string
  riderPhone?: string
  storeId?: string
  storeName?: string
  amount: number
  status: string
  note: string
  createdAt: string
  orderNumbers: string[]
  itemCount: number
  outstanding: number
  reconciliation?: {
    id: string
    status: string
    verifiedAmount: number
    discrepancy: number
    note: string
    adminName: string
    adminId: string
    createdAt: string
  } | null
}

export async function listCodSubmissions(storeId?: string) {
  const query = new URLSearchParams()
  if (storeId) query.set('storeId', storeId)
  const qs = query.toString()
  const payload = (await apiFetch(`/admin/cod/submissions${qs ? `?${qs}` : ''}`)) as {
    submissions: CodSubmissionRow[]
  }
  return payload.submissions ?? []
}

export async function reconcileCodSubmission(
  id: string,
  input: { verifiedAmount: number; note?: string; action?: 'reconcile' | 'reject' },
) {
  return apiFetch(`/admin/cod/submissions/${encodeURIComponent(id)}/reconcile`, {
    method: 'POST',
    body: JSON.stringify(input),
  }) as Promise<{ reconciliation: Record<string, unknown> }>
}
