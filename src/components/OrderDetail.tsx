import { useEffect, useState } from 'react'
import { Modal } from './Modal'
import { canAssignOrReassignRider } from '../lib/deliveryOps'
import { formatActivityDetail, formatWhen, isPickupOrder, money, orderFlowStatuses, orderLabel } from '../lib/format'
import { useDashboard } from '../context/DashboardContext'
import { apiFetch } from '../services/http'
import type { AdminOrder, OrderStatus } from '../types'

type DeliveryProofRow = {
  id: string
  kind?: string
  riderId: string
  riderName: string
  mimeType: string
  byteSize: number
  lat?: number | null
  lng?: number | null
  gpsVerified?: boolean
  gpsDistanceM?: number | null
  note?: string
  createdAt: string
}

type DeliveryVerificationMeta = {
  otpVerified?: boolean
  otpVerifiedAt?: string | null
  deliveredAt?: string | null
  podLat?: number | null
  podLng?: number | null
  podGpsVerified?: boolean
  podGpsDistanceM?: number | null
  deliveryFailedAt?: string | null
  deliveryFailReason?: string
}

function isDeliveryOtpBlocked(order: AdminOrder) {
  if (isPickupOrder(order)) return false
  const dv = order.deliveryVerification
  if (!dv) return false
  return Boolean(dv.otpPending || (dv.otpRequired && !dv.otpVerified))
}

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
      return isDeliveryOtpBlocked(order) ? [] : [{ label: 'Mark delivered', status: 'delivered' }]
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

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function OrderDetail({ order, onClose }: { order: AdminOrder | null; onClose: () => void }) {
  const { updateOrderStatus, assignOrderRider, notify } = useDashboard()
  const actions = order ? nextActions(order) : []
  const [riders, setRiders] = useState<RiderOption[]>([])
  const [selectedRiderId, setSelectedRiderId] = useState('')
  const [assigning, setAssigning] = useState(false)
  const [proofs, setProofs] = useState<DeliveryProofRow[]>([])
  const [podMeta, setPodMeta] = useState<DeliveryVerificationMeta | null>(null)
  const [proofsLoading, setProofsLoading] = useState(false)
  const [proofsError, setProofsError] = useState('')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewLabel, setPreviewLabel] = useState('')
  const [proofBusyId, setProofBusyId] = useState<string | null>(null)

  useEffect(() => {
    setSelectedRiderId('')
    setRiders([])
    if (!order?.pharmacyId || !canAssignOrReassignRider(order)) return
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
  }, [order?.id, order?.pharmacyId, order?.status, order?.deliveryType, order?.riderId, notify])

  useEffect(() => {
    setProofs([])
    setProofsError('')
    setPreviewUrl((current) => {
      if (current) URL.revokeObjectURL(current)
      return null
    })
    setPreviewLabel('')
    if (!order?.id || isPickupOrder(order)) return
    let cancelled = false
    setProofsLoading(true)
    void apiFetch(`/admin/orders/${encodeURIComponent(order.id)}/delivery-proofs`)
      .then((payload) => {
        if (cancelled) return
        const body = payload as {
          proofs?: DeliveryProofRow[]
          deliveryVerification?: DeliveryVerificationMeta
        }
        setProofs(body.proofs || [])
        setPodMeta(body.deliveryVerification || null)
      })
      .catch((err) => {
        if (!cancelled) {
          setProofs([])
          setProofsError(err instanceof Error ? err.message : 'Could not load delivery proofs')
        }
      })
      .finally(() => {
        if (!cancelled) setProofsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [order?.id, order?.deliveryType])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const showAssign = Boolean(order && canAssignOrReassignRider(order))
  const canSubmitAssign =
    showAssign &&
    Boolean(selectedRiderId) &&
    selectedRiderId !== (order?.riderId || '') &&
    riders.length > 0

  async function openProof(proof: DeliveryProofRow, mode: 'preview' | 'download') {
    if (!order) return
    setProofBusyId(proof.id)
    try {
      const blob = (await apiFetch(
        `/admin/orders/${encodeURIComponent(order.id)}/delivery-proofs/${encodeURIComponent(proof.id)}`,
      )) as Blob
      const url = URL.createObjectURL(blob)
      if (mode === 'download') {
        const anchor = document.createElement('a')
        const ext = proof.mimeType.includes('png')
          ? 'png'
          : proof.mimeType.includes('webp')
            ? 'webp'
            : 'jpg'
        anchor.href = url
        anchor.download = `delivery-proof-${order.id}-${proof.id.slice(0, 8)}.${ext}`
        document.body.appendChild(anchor)
        anchor.click()
        anchor.remove()
        URL.revokeObjectURL(url)
        return
      }
      setPreviewUrl((current) => {
        if (current) URL.revokeObjectURL(current)
        return url
      })
      setPreviewLabel(`Uploaded ${formatWhen(proof.createdAt)} · ${proof.riderName}`)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not open delivery proof')
    } finally {
      setProofBusyId(null)
    }
  }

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
              {!isPickupOrder(order) ? (
                <>
                  <div className="profile-stat">
                    <span>Delivery OTP</span>
                    <b>
                      {order.deliveryVerification?.otpVerified
                        ? `Verified${order.deliveryVerification.otpVerifiedAt ? ` · ${formatWhen(order.deliveryVerification.otpVerifiedAt)}` : ''}`
                        : order.deliveryVerification?.otpPending
                          ? 'Code sent — awaiting verify'
                          : order.deliveryVerification?.otpRequired
                            ? 'Required — not verified'
                            : 'Not required'}
                    </b>
                  </div>
                  <div className="profile-stat">
                    <span>POD photos</span>
                    <b>
                      {order.deliveryVerification?.proofCount ?? 0}
                      {order.deliveryVerification?.proofRequired ? ' · required' : ' · optional'}
                    </b>
                  </div>
                  {order.deliveryVerification?.arrivedAt ? (
                    <div className="profile-stat">
                      <span>Rider arrived</span>
                      <b>{formatWhen(order.deliveryVerification.arrivedAt)}</b>
                    </div>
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
                  {orderFlowStatuses(order)
                    .filter((st) => !(st === 'delivered' && isDeliveryOtpBlocked(order)))
                    .map((status) => (
                      <option key={status} value={status}>{orderLabel(status)}</option>
                    ))}
                </select>
              </div>
              {isDeliveryOtpBlocked(order) ? (
                <p className="sub" style={{ color: '#d97706', marginTop: 6 }}>
                  Strict OTP SOP: Rider must verify customer delivery OTP before this order can be marked delivered.
                </p>
              ) : null}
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

              {!isPickupOrder(order) ? (
                <>
                  <h4 className="detail-section">Proof of delivery</h4>
                  {podMeta ? (
                    <div className="profile-stat-stack" style={{ marginBottom: 12 }}>
                      <div className="profile-stat">
                        <span>OTP</span>
                        <b>{podMeta.otpVerified ? `Verified ${podMeta.otpVerifiedAt ? formatWhen(podMeta.otpVerifiedAt) : ''}` : 'Not verified'}</b>
                      </div>
                      <div className="profile-stat">
                        <span>GPS</span>
                        <b>
                          {podMeta.podGpsVerified
                            ? `Verified${podMeta.podGpsDistanceM != null ? ` (${Math.round(podMeta.podGpsDistanceM)} m)` : ''}`
                            : 'Not verified'}
                          {podMeta.podLat != null && podMeta.podLng != null
                            ? ` · ${podMeta.podLat.toFixed(5)}, ${podMeta.podLng.toFixed(5)}`
                            : ''}
                        </b>
                      </div>
                      <div className="profile-stat">
                        <span>Delivered at</span>
                        <b>{podMeta.deliveredAt ? formatWhen(podMeta.deliveredAt) : '—'}</b>
                      </div>
                      {podMeta.deliveryFailedAt ? (
                        <div className="profile-stat">
                          <span>Failed delivery</span>
                          <b>
                            {formatWhen(podMeta.deliveryFailedAt)}
                            {podMeta.deliveryFailReason ? ` · ${podMeta.deliveryFailReason}` : ''}
                          </b>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  {proofsLoading ? <p className="sub">Loading proofs…</p> : null}
                  {!proofsLoading && proofsError ? (
                    <p className="sub" style={{ color: 'var(--bad)' }}>
                      {proofsError}
                    </p>
                  ) : null}
                  {!proofsLoading && !proofsError && proofs.length === 0 ? (
                    <p className="sub">No proof of delivery uploaded for this order.</p>
                  ) : null}
                  {!proofsLoading && !proofsError && proofs.length > 0 ? (
                    <div className="table-wrap">
                      <table className="table-static">
                        <thead>
                          <tr>
                            <th>Uploaded</th>
                            <th>Rider</th>
                            <th>Type</th>
                            <th>Size</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {proofs.map((proof) => (
                            <tr key={proof.id}>
                              <td>{formatWhen(proof.createdAt)}</td>
                              <td>{proof.riderName || '—'}</td>
                              <td>
                                {proof.kind || 'photo'} · {proof.mimeType}
                                {proof.gpsVerified ? ' · GPS ok' : ''}
                                {proof.lat != null && proof.lng != null
                                  ? ` · ${proof.lat.toFixed(4)}, ${proof.lng.toFixed(4)}`
                                  : ''}
                              </td>
                              <td>{formatBytes(proof.byteSize)}</td>
                              <td>
                                <div className="btn-row" style={{ flexWrap: 'wrap' }}>
                                  <button
                                    className="btn-soft"
                                    type="button"
                                    disabled={proofBusyId === proof.id}
                                    onClick={() => void openProof(proof, 'preview')}
                                  >
                                    {proofBusyId === proof.id ? 'Opening…' : 'Preview'}
                                  </button>
                                  <button
                                    className="btn-soft"
                                    type="button"
                                    disabled={proofBusyId === proof.id}
                                    onClick={() => void openProof(proof, 'download')}
                                  >
                                    Download
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                  {previewUrl ? (
                    <div style={{ marginTop: 12 }}>
                      <p className="sub" style={{ marginBottom: 8 }}>
                        {previewLabel}
                      </p>
                      <img
                        src={previewUrl}
                        alt="Delivery proof"
                        style={{
                          maxWidth: '100%',
                          maxHeight: 320,
                          objectFit: 'contain',
                          border: '1px solid var(--line, #ddd)',
                          borderRadius: 8,
                          background: '#f8f8f8',
                        }}
                      />
                      <div className="btn-row" style={{ marginTop: 8 }}>
                        <button
                          className="btn-soft"
                          type="button"
                          onClick={() => {
                            setPreviewUrl((current) => {
                              if (current) URL.revokeObjectURL(current)
                              return null
                            })
                            setPreviewLabel('')
                          }}
                        >
                          Close preview
                        </button>
                      </div>
                    </div>
                  ) : null}
                </>
              ) : null}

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
                            <td>{formatActivityDetail(activity.detail)}</td>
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

          {showAssign ? (
            <div className="modal-actions" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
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
                  {riders
                    .filter((rider) => rider.id !== order.riderId)
                    .map((rider) => (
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
                disabled={!canSubmitAssign || assigning}
                onClick={() => {
                  if (!canSubmitAssign) return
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
              {riders.length === 0 ? (
                <p className="sub" style={{ width: '100%', margin: 0 }}>
                  No approved active riders for this pharmacy.
                </p>
              ) : null}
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
