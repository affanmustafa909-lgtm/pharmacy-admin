import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Bike,
  Check,
  ClipboardList,
  FileText,
  MapPin,
  Package,
  Plus,
  RefreshCw,
  Search,
  Truck,
  Wallet,
  X,
} from 'lucide-react'
import { Modal } from '../components/Modal'
import { RiderTrackingMap } from '../components/RiderTrackingMap'
import { useDashboard } from '../context/DashboardContext'
import {
  BOARD_COLUMNS,
  boardColumnForOrder,
  canAssignOrReassignRider,
  isCodOrder,
  isDeliveryOrder,
  needsRiderAssignment,
  statusBadgeClass,
  type DeliveryBoardColumn,
} from '../lib/deliveryOps'
import { formatWhen, money, orderLabel } from '../lib/format'
import { hashQuery } from '../nav'
import {
  approveAdminRider,
  createAdminRider,
  getAdminRiderDetail,
  listAdminRiders,
  acknowledgeDeliveryException,
  listCodSubmissions,
  listDeliveryExceptions,
  patchAdminRider,
  reconcileCodSubmission,
  rejectAdminRider,
  type AdminRider,
  type CodSubmissionRow,
  type DeliveryExceptionRow,
  type RiderApprovalStatus,
  type RiderOrderHistoryItem,
} from '../services/ridersApi'

function locationFreshnessLabel(recordedAt?: string | null, lat?: number | null, lng?: number | null) {
  if (lat == null || lng == null || !recordedAt) return { label: 'Unavailable', tone: 'off' as const }
  const age = Date.now() - new Date(recordedAt).getTime()
  if (!Number.isFinite(age) || age < 0) return { label: 'Unavailable', tone: 'off' as const }
  if (age > 2 * 60 * 1000) return { label: `Stale (${Math.round(age / 1000)}s)`, tone: 'warn' as const }
  return { label: 'Fresh', tone: 'on' as const }
}
import { fetchPrivateObjectUrl } from '../services/http'
import type { AdminOrder } from '../types'

type HubTab = 'overview' | 'map' | 'riders' | 'assignments' | 'board' | 'cod' | 'exceptions'
type RiderFilter = 'all' | 'pending' | 'approved' | 'rejected' | 'active' | 'inactive' | 'available'

const PAGE_SIZE = 12


function approvalLabel(status: RiderApprovalStatus) {
  if (status === 'pending') return 'Pending'
  if (status === 'approved') return 'Approved'
  return 'Rejected'
}

const HUB_TABS: HubTab[] = ['overview', 'riders', 'assignments', 'board', 'cod', 'exceptions']

function hubFromHash(): HubTab {
  const q = hashQuery('tab') as HubTab
  return HUB_TABS.includes(q) ? q : 'overview'
}

export function RidersPage() {
  const {
    snapshot,
    notify,
    activeStoreId,
    activeStore,
    assignOrderRider,
    reload,
  } = useDashboard()
  const pharmacies = snapshot?.pharmacies ?? []
  const canReconcileCod =
    snapshot?.admin.roleKey === 'ADMIN' ||
    snapshot?.admin.deskRole === 'OWNER' ||
    snapshot?.admin.deskRole === 'STORE_MANAGER'
  const orders = useMemo(
    () =>
      (snapshot?.orders ?? []).filter(
        (order) =>
          isDeliveryOrder(order) &&
          (!activeStoreId || order.pharmacyId === activeStoreId),
      ),
    [snapshot?.orders, activeStoreId],
  )

  const [hub, setHub] = useState<HubTab>(hubFromHash)

  useEffect(() => {
    const sync = () => {
      const q = hashQuery('tab') as HubTab
      if (HUB_TABS.includes(q)) setHub(q)
    }
    window.addEventListener('hashchange', sync)
    window.addEventListener('popstate', sync)
    return () => {
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('popstate', sync)
    }
  }, [])
  const [riderFilter, setRiderFilter] = useState<RiderFilter>('all')
  const [riders, setRiders] = useState<AdminRider[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState(false)

  const [selectedId, setSelectedId] = useState('')
  const [detailOpen, setDetailOpen] = useState(false)
  const [detailOrders, setDetailOrders] = useState<RiderOrderHistoryItem[]>([])
  const [detailLoading, setDetailLoading] = useState(false)

  const [approveStoreId, setApproveStoreId] = useState('')
  const [makePrimary, setMakePrimary] = useState(false)
  const [rejectReason, setRejectReason] = useState('Documents were not accepted')
  const [confirmAction, setConfirmAction] = useState<null | 'approve' | 'reject' | 'toggle'>(null)

  const [previewUrl, setPreviewUrl] = useState('')
  const [previewMime, setPreviewMime] = useState('')
  const [previewTitle, setPreviewTitle] = useState('')

  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    vehicle: 'Bike',
    storeId: '',
    notes: '',
  })

  const [assignOrderId, setAssignOrderId] = useState('')
  const [assignRiderId, setAssignRiderId] = useState('')
  const [assignOpen, setAssignOpen] = useState(false)
  const [storeRiders, setStoreRiders] = useState<AdminRider[]>([])
  const [assignBusy, setAssignBusy] = useState(false)
  const [boardFilter, setBoardFilter] = useState<DeliveryBoardColumn | 'all'>('all')
  const [codQuery, setCodQuery] = useState('')
  const [exceptions, setExceptions] = useState<DeliveryExceptionRow[]>([])
  const [exceptionsLoading, setExceptionsLoading] = useState(false)
  const [exceptionsError, setExceptionsError] = useState('')
  const [codSubmissions, setCodSubmissions] = useState<CodSubmissionRow[]>([])
  const [codSubmissionsLoading, setCodSubmissionsLoading] = useState(false)
  const [codSubmissionsError, setCodSubmissionsError] = useState('')

  const loadRiders = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      // Always load full directory; filters/pagination are client-side for dashboard stats.
      const list = await listAdminRiders({
        status: 'all',
        storeId: activeStoreId || undefined,
      })
      setRiders(list)
    } catch (err) {
      setRiders([])
      setError(err instanceof Error ? err.message : 'Could not load riders')
    } finally {
      setLoading(false)
    }
  }, [activeStoreId])

  useEffect(() => {
    void loadRiders()
  }, [loadRiders])

  useEffect(() => {
    setPage(1)
  }, [query, riderFilter, hub])

  useEffect(() => {
    if (!createForm.storeId) {
      setCreateForm((prev) => ({
        ...prev,
        storeId: activeStoreId || pharmacies[0]?.id || '',
      }))
    }
  }, [activeStoreId, pharmacies, createForm.storeId])

  const filteredRiders = useMemo(() => {
    let rows = riders
    if (riderFilter === 'pending' || riderFilter === 'approved' || riderFilter === 'rejected') {
      rows = rows.filter((item) => item.approvalStatus === riderFilter)
    }
    if (riderFilter === 'active') rows = rows.filter((item) => item.approvalStatus === 'approved' && item.active)
    if (riderFilter === 'available') {
      rows = rows.filter(
        (item) =>
          item.approvalStatus === 'approved' &&
          item.active &&
          !item.isDelivering &&
          !item.currentOrderNumber,
      )
    }
    if (riderFilter === 'inactive') {
      rows = rows.filter((item) => item.approvalStatus === 'approved' && !item.active)
    }
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((rider) =>
      `${rider.name} ${rider.email ?? ''} ${rider.phone} ${rider.storeName ?? ''} ${
        rider.currentOrderNumber ?? ''
      }`
        .toLowerCase()
        .includes(q),
    )
  }, [riders, riderFilter, query])

  const pagedRiders = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE
    return filteredRiders.slice(start, start + PAGE_SIZE)
  }, [filteredRiders, page])

  const pageCount = Math.max(1, Math.ceil(filteredRiders.length / PAGE_SIZE))

  const selected = useMemo(
    () => filteredRiders.find((item) => item.id === selectedId) ?? riders.find((item) => item.id === selectedId) ?? null,
    [filteredRiders, riders, selectedId],
  )

  const stats = useMemo(() => {
    const all = riders
    const approved = all.filter((item) => item.approvalStatus === 'approved')
    return {
      total: all.length,
      pending: all.filter((item) => item.approvalStatus === 'pending').length,
      approved: approved.length,
      rejected: all.filter((item) => item.approvalStatus === 'rejected').length,
      delivering: all.filter((item) => item.isDelivering).length,
      available: approved.filter((item) => item.active && !item.isDelivering && !item.currentOrderNumber).length,
    }
  }, [riders])

  const boardGroups = useMemo(() => {
    const map: Record<DeliveryBoardColumn, AdminOrder[]> = {
      awaiting: [],
      assigned: [],
      accepted: [],
      in_transit: [],
      delivered: [],
      reassign: [],
    }
    for (const order of orders) {
      const column = boardColumnForOrder(order)
      if (column) map[column].push(order)
    }
    return map
  }, [orders])

  const assignmentOrders = useMemo(() => {
    return orders
      .filter((order) => order.status !== 'cancelled')
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
  }, [orders])

  const codOrders = useMemo(() => {
    const rows = orders.filter((order) => isCodOrder(order))
    const q = codQuery.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((order) =>
      `${order.id} ${order.customerName} ${order.riderName ?? ''} ${order.pharmacyName}`
        .toLowerCase()
        .includes(q),
    )
  }, [orders, codQuery])

  useEffect(() => {
    if (!selected) return
    setApproveStoreId(
      selected.storeId ||
        pharmacies.find((store) => store.name === selected.preferredStoreName)?.id ||
        activeStoreId ||
        pharmacies[0]?.id ||
        '',
    )
    setMakePrimary(false)
    setRejectReason(selected.rejectedReason || 'Documents were not accepted')
  }, [selected?.id, selected?.storeId, selected?.preferredStoreName, selected?.rejectedReason, pharmacies, activeStoreId])

  const loadExceptions = useCallback(async () => {
    setExceptionsLoading(true)
    setExceptionsError('')
    try {
      const rows = await listDeliveryExceptions(activeStoreId || undefined)
      setExceptions(rows)
    } catch (err) {
      setExceptionsError(err instanceof Error ? err.message : 'Could not load exceptions')
      setExceptions([])
    } finally {
      setExceptionsLoading(false)
    }
  }, [activeStoreId])

  useEffect(() => {
    if (hub === 'exceptions') void loadExceptions()
  }, [hub, loadExceptions])

  const loadCodSubmissionsList = useCallback(async () => {
    setCodSubmissionsLoading(true)
    setCodSubmissionsError('')
    try {
      const rows = await listCodSubmissions(activeStoreId || undefined)
      setCodSubmissions(rows)
    } catch (err) {
      setCodSubmissionsError(err instanceof Error ? err.message : 'Could not load COD submissions')
      setCodSubmissions([])
    } finally {
      setCodSubmissionsLoading(false)
    }
  }, [activeStoreId])

  useEffect(() => {
    if (hub === 'cod') void loadCodSubmissionsList()
  }, [hub, loadCodSubmissionsList])

  async function openRiderDetail(rider: AdminRider) {
    setSelectedId(rider.id)
    setDetailOpen(true)
    setDetailLoading(true)
    setDetailOrders([])
    try {
      const payload = await getAdminRiderDetail(rider.id)
      setDetailOrders(payload.orders ?? [])
      setRiders((prev) => prev.map((item) => (item.id === payload.rider.id ? { ...item, ...payload.rider } : item)))
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load rider detail')
    } finally {
      setDetailLoading(false)
    }
  }

  async function runApprove() {
    if (!selected || !approveStoreId) {
      notify('Choose a pharmacy before approving')
      return
    }
    setBusy(true)
    try {
      await approveAdminRider(selected.id, approveStoreId, makePrimary)
      notify(`${selected.name} approved`)
      setConfirmAction(null)
      setDetailOpen(false)
      setRiderFilter('approved')
      await loadRiders()
      await reload()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not approve rider')
    } finally {
      setBusy(false)
    }
  }

  async function runReject() {
    if (!selected) return
    const reason = rejectReason.trim()
    if (!reason) {
      notify('Enter a rejection reason')
      return
    }
    setBusy(true)
    try {
      await rejectAdminRider(selected.id, reason)
      notify(`${selected.name} rejected`)
      setConfirmAction(null)
      setDetailOpen(false)
      setRiderFilter('rejected')
      await loadRiders()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not reject rider')
    } finally {
      setBusy(false)
    }
  }

  async function runToggleActive() {
    if (!selected) return
    setBusy(true)
    try {
      await patchAdminRider(selected.id, { active: !selected.active })
      notify(selected.active ? `${selected.name} set inactive` : `${selected.name} set active`)
      setConfirmAction(null)
      await loadRiders()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update availability')
    } finally {
      setBusy(false)
    }
  }

  async function submitCreate() {
    const name = createForm.name.trim()
    const email = createForm.email.trim()
    const password = createForm.password
    const storeId = createForm.storeId
    if (!name || !email || !password || !storeId) {
      notify('Name, email, password, and store are required')
      return
    }
    if (password.length < 6) {
      notify('Password must be at least 6 characters')
      return
    }
    setBusy(true)
    try {
      await createAdminRider({
        storeId,
        name,
        email,
        password,
        phone: createForm.phone.trim() || undefined,
        vehicle: createForm.vehicle,
        notes: createForm.notes.trim() || undefined,
        requireApproval: true,
      })
      notify(`${name} created as pending — approve after document review`)
      setCreateOpen(false)
      setCreateForm({
        name: '',
        email: '',
        password: '',
        phone: '',
        vehicle: 'Bike',
        storeId: activeStoreId || pharmacies[0]?.id || '',
        notes: '',
      })
      setRiderFilter('pending')
      setHub('riders')
      await loadRiders()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create rider')
    } finally {
      setBusy(false)
    }
  }

  async function openAssign(order: AdminOrder) {
    setAssignOrderId(order.id)
    // Start empty on reassign so Confirm cannot resubmit the same rider (API 400).
    setAssignRiderId('')
    setAssignOpen(true)
    setStoreRiders([])
    try {
      const list = await listAdminRiders({ storeId: order.pharmacyId, status: 'approved' })
      setStoreRiders(list.filter((item) => item.active && item.approvalStatus === 'approved'))
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load store riders')
    }
  }

  async function confirmAssign() {
    if (!assignOrderId || !assignRiderId) {
      notify('Select a rider')
      return
    }
    if (assignTarget?.riderId && assignRiderId === assignTarget.riderId) {
      notify('Choose a different rider to reassign')
      return
    }
    setAssignBusy(true)
    try {
      await assignOrderRider(assignOrderId, assignRiderId)
      notify(`Order ${assignOrderId} assigned`)
      setAssignOpen(false)
      await reload()
      await loadRiders()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Assignment failed')
    } finally {
      setAssignBusy(false)
    }
  }

  async function openPreview(title: string, url?: string) {
    if (!url) {
      notify('Document not uploaded')
      return
    }
    try {
      if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl)
      if (url.startsWith('http')) {
        setPreviewTitle(title)
        setPreviewMime('')
        setPreviewUrl(url)
        return
      }
      const { url: objectUrl, type } = await fetchPrivateObjectUrl(url)
      setPreviewTitle(title)
      setPreviewMime(type)
      setPreviewUrl(objectUrl)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not open document')
    }
  }

  const assignTarget = assignmentOrders.find((order) => order.id === assignOrderId) ?? null

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Rider Management &amp; Delivery</h1>
          <p className="sub">
            Approve riders, assign deliveries, monitor the board, and review COD collections
            {activeStore ? (
              <>
                {' '}
                · workspace <strong>{activeStore.name}</strong>
              </>
            ) : null}
            .
          </p>
        </div>
        <div className="btn-row">
          <button className="btn-soft" type="button" onClick={() => void Promise.all([loadRiders(), reload()])}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button className="btn" type="button" onClick={() => setCreateOpen(true)}>
            <Plus size={15} /> Add rider
          </button>
        </div>
      </div>

      <div className="hub-tabs" role="tablist" aria-label="Rider management sections">
        {(
          [
            ['overview', 'Overview', LayoutIcon],
            ['map', 'Tracking map', MapPin],
            ['riders', 'Riders', Bike],
            ['assignments', 'Assignments', Package],
            ['board', 'Delivery board', Truck],
            ['exceptions', 'Exceptions', AlertTriangle],
            ['cod', 'COD', Wallet],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={hub === id}
            className={hub === id ? 'hub-tab is-on' : 'hub-tab'}
            onClick={() => setHub(id)}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {hub === 'overview' ? (
        <>
          <OverviewSection
            stats={stats}
            boardGroups={boardGroups}
            loading={loading}
            error={error}
            onOpenRiders={(filter) => {
              setRiderFilter(filter)
              setHub('riders')
            }}
            onOpenBoard={() => setHub('board')}
            onRetry={() => void loadRiders()}
          />
          <RiderTrackingMap
            riders={riders}
            stores={snapshot?.pharmacies ?? []}
            onSelectRider={(riderId) => {
              const found = riders.find((r) => r.id === riderId)
              if (found) void openRiderDetail(found)
            }}
            onRefresh={() => void loadRiders()}
            refreshing={loading}
          />
        </>
      ) : null}

      {hub === 'map' ? (
        <RiderTrackingMap
          riders={riders}
          stores={snapshot?.pharmacies ?? []}
          onSelectRider={(riderId) => {
            const found = riders.find((r) => r.id === riderId)
            if (found) void openRiderDetail(found)
          }}
          onRefresh={() => void loadRiders()}
          refreshing={loading}
        />
      ) : null}

      {hub === 'riders' ? (
        <>
          <div className="btn-row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
            {(
              [
                ['all', 'All'],
                ['pending', 'Pending'],
                ['approved', 'Approved'],
                ['rejected', 'Rejected'],
                ['active', 'Active'],
                ['inactive', 'Inactive'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={riderFilter === id ? 'btn-dark' : 'btn-soft'}
                onClick={() => setRiderFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="toolbar">
            <Search size={16} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, email, phone, order…"
              aria-label="Search riders"
            />
            <span className="count-pill">{filteredRiders.length} shown</span>
          </div>

          {loading ? <div className="empty">Loading riders…</div> : null}
          {!loading && error ? (
            <div className="empty">
              <p className="sub" style={{ color: 'var(--bad)' }}>
                {error}
              </p>
              <button className="btn-soft" type="button" onClick={() => void loadRiders()}>
                Try again
              </button>
            </div>
          ) : null}
          {!loading && !error && filteredRiders.length === 0 ? (
            <div className="empty">No riders match this filter.</div>
          ) : null}

          {!loading && !error && filteredRiders.length > 0 ? (
            <div className="card table-wrap">
              <table className="table-static">
                <thead>
                  <tr>
                    <th>Rider</th>
                    <th>Contact</th>
                    <th>Store</th>
                    <th>Status</th>
                    <th>Availability</th>
                    <th>Current order</th>
                    <th>Registered</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pagedRiders.map((rider) => (
                    <tr key={rider.id}>
                      <td>
                        <strong>{rider.name}</strong>
                        <div className="sub">{rider.vehicle || 'Bike'}</div>
                      </td>
                      <td>
                        <div>{rider.email || '—'}</div>
                        <div className="sub">{rider.phone || '—'}</div>
                      </td>
                      <td>{rider.storeName || rider.preferredStoreName || '—'}</td>
                      <td>
                        <span className={rider.approvalStatus === 'approved' ? 'tag on' : 'tag'}>
                          {approvalLabel(rider.approvalStatus)}
                        </span>
                      </td>
                      <td>
                        {rider.approvalStatus !== 'approved'
                          ? '—'
                          : !rider.active
                            ? 'Inactive'
                            : rider.isDelivering || rider.currentOrderNumber
                              ? 'Assigned'
                              : 'Available'}
                      </td>
                      <td>{rider.currentOrderNumber || '—'}</td>
                      <td>{rider.createdAt ? formatWhen(rider.createdAt) : '—'}</td>
                      <td>
                        <button className="btn-soft" type="button" onClick={() => void openRiderDetail(rider)}>
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="btn-row" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
                <button className="btn-soft" type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </button>
                <span className="sub">
                  Page {page} / {pageCount}
                </span>
                <button
                  className="btn-soft"
                  type="button"
                  disabled={page >= pageCount}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      {hub === 'assignments' ? (
        <AssignmentsSection
          orders={assignmentOrders}
          onAssign={(order) => void openAssign(order)}
        />
      ) : null}

      {hub === 'board' ? (
        <BoardSection
          boardGroups={boardGroups}
          boardFilter={boardFilter}
          setBoardFilter={setBoardFilter}
          onAssign={(order) => void openAssign(order)}
        />
      ) : null}

      {hub === 'exceptions' ? (
        <ExceptionsSection
          rows={exceptions}
          loading={exceptionsLoading}
          error={exceptionsError}
          onRetry={() => void loadExceptions()}
          onAssign={(row) => {
            const orderNumber = row.orderNumber
            const order = orders.find((item) => item.id === orderNumber)
            if (order) {
              void openAssign(order)
              return
            }
            const fromSnapshot = (snapshot?.orders ?? []).find((item) => item.id === orderNumber)
            if (fromSnapshot && isDeliveryOrder(fromSnapshot)) {
              void openAssign(fromSnapshot)
              return
            }
            // Exception rows carry enough identity to open reassignment even when the board
            // snapshot is stale or filtered away from this order.
            void openAssign({
              id: orderNumber,
              customerId: '',
              customerName: row.customerName || 'Customer',
              customerPhone: row.customerPhone || '',
              pharmacyId: row.storeId,
              pharmacyName: '',
              riderId: row.riderId || row.reportedRiderId || null,
              riderName: row.riderName || null,
              itemSummary: row.detail || 'Delivery exception',
              total: 0,
              status: (row.orderStatus as AdminOrder['status']) || 'out_for_delivery',
              channel: 'app',
              addressLine: row.addressLine || '',
              createdAt: row.createdAt,
            })
          }}
          onAcknowledge={async (row) => {
            const note = window.prompt(
              `Acknowledge exception for ${row.orderNumber} (does not mark delivered)`,
              'Reviewed — following up with rider/customer',
            )
            if (!note || note.trim().length < 3) return
            try {
              await acknowledgeDeliveryException(row.orderNumber, note.trim(), row.id)
              notify(`Exception acknowledged for ${row.orderNumber}`)
              await loadExceptions()
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Could not acknowledge exception')
            }
          }}
        />
      ) : null}

      {hub === 'cod' ? (
        <CodSection
          orders={codOrders}
          query={codQuery}
          setQuery={setCodQuery}
          submissions={codSubmissions}
          submissionsLoading={codSubmissionsLoading}
          submissionsError={codSubmissionsError}
          canDecide={canReconcileCod}
          onRetrySubmissions={() => void loadCodSubmissionsList()}
          onReconcile={async (row) => {
            if (!canReconcileCod) {
              notify('Your role cannot reconcile COD cash')
              return
            }
            const raw = window.prompt(
              `Verified cash amount for ${row.reference} (submitted ${money(row.amount)})`,
              String(row.amount),
            )
            if (raw == null) return
            const verifiedAmount = Number(raw)
            if (!Number.isFinite(verifiedAmount)) {
              notify('Enter a valid verified amount')
              return
            }
            const note =
              window.prompt('Reconciliation note (optional)', 'Cash counted and matched') || undefined
            try {
              await reconcileCodSubmission(row.id, { verifiedAmount, note, action: 'reconcile' })
              notify(`Reconciled ${row.reference}`)
              await loadCodSubmissionsList()
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Could not reconcile submission')
            }
          }}
          onReject={async (row) => {
            if (!canReconcileCod) {
              notify('Your role cannot reject COD cash')
              return
            }
            const reason = window.prompt(
              `Rejection reason for ${row.reference} (required)`,
              '',
            )
            if (reason == null) return
            const trimmed = reason.trim()
            if (trimmed.length < 3) {
              notify('Enter a meaningful rejection reason')
              return
            }
            try {
              await reconcileCodSubmission(row.id, {
                verifiedAmount: 0,
                note: trimmed,
                action: 'reject',
              })
              notify(`Rejected ${row.reference}`)
              await loadCodSubmissionsList()
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Could not reject submission')
            }
          }}
        />
      ) : null}

      <Modal
        open={detailOpen && Boolean(selected)}
        wide
        title={selected?.name || 'Rider'}
        subtitle="Profile, documents, assignments, and history"
        onClose={() => setDetailOpen(false)}
      >
        {selected ? (
          <RiderDetailBody
            rider={selected}
            orders={detailOrders}
            loading={detailLoading}
            pharmacies={pharmacies}
            approveStoreId={approveStoreId}
            setApproveStoreId={setApproveStoreId}
            makePrimary={makePrimary}
            setMakePrimary={setMakePrimary}
            rejectReason={rejectReason}
            setRejectReason={setRejectReason}
            busy={busy}
            onPreview={openPreview}
            onAskApprove={() => setConfirmAction('approve')}
            onAskReject={() => setConfirmAction('reject')}
            onAskToggle={() => setConfirmAction('toggle')}
          />
        ) : null}
      </Modal>

      <Modal
        open={Boolean(previewUrl)}
        title={previewTitle || 'Document'}
        onClose={() => {
          if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl)
          setPreviewUrl('')
          setPreviewMime('')
        }}
      >
        {previewUrl ? (
          previewMime === 'application/pdf' || previewUrl.toLowerCase().endsWith('.pdf') ? (
            <iframe title={previewTitle} src={previewUrl} style={{ width: '100%', height: 480, border: 0 }} />
          ) : (
            <img src={previewUrl} alt={previewTitle} style={{ width: '100%', borderRadius: 12 }} />
          )
        ) : null}
      </Modal>

      <Modal
        open={createOpen}
        title="Add rider"
        subtitle="Creates a pending rider with login credentials. Approve after you verify identity documents."
        onClose={() => setCreateOpen(false)}
      >
        <div className="split-2">
          <label className="field">
            Full name
            <input
              value={createForm.name}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, name: e.target.value }))}
            />
          </label>
          <label className="field">
            Phone
            <input
              value={createForm.phone}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, phone: e.target.value }))}
            />
          </label>
          <label className="field">
            Email (login)
            <input
              type="email"
              value={createForm.email}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, email: e.target.value }))}
            />
          </label>
          <label className="field">
            Temporary password
            <input
              type="password"
              value={createForm.password}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, password: e.target.value }))}
            />
          </label>
          <label className="field">
            Store
            <select
              value={createForm.storeId}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, storeId: e.target.value }))}
            >
              <option value="">Select pharmacy</option>
              {pharmacies.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Vehicle
            <select
              value={createForm.vehicle}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, vehicle: e.target.value }))}
            >
              {['Bike', 'Scooter', 'Car', 'Walk'].map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field" style={{ marginTop: 10 }}>
          Notes
          <textarea
            rows={3}
            value={createForm.notes}
            onChange={(e) => setCreateForm((prev) => ({ ...prev, notes: e.target.value }))}
          />
        </label>
        <p className="sub" style={{ marginTop: 8 }}>
          Identity documents are still required via Rider App registration or existing application uploads before
          approval when available. This admin create path always starts as <strong>pending</strong>.
        </p>
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={() => setCreateOpen(false)}>
            Cancel
          </button>
          <button className="btn" type="button" disabled={busy} onClick={() => void submitCreate()}>
            Create pending rider
          </button>
        </div>
      </Modal>

      <Modal
        open={assignOpen}
        title={assignTarget?.riderId ? 'Reassign rider' : 'Assign rider'}
        subtitle={assignTarget ? `Order ${assignTarget.id} · ${assignTarget.pharmacyName}` : ''}
        onClose={() => setAssignOpen(false)}
      >
        {assignTarget ? (
          <>
            <p className="sub">
              {assignTarget.customerName} · {assignTarget.addressLine || 'No address'} ·{' '}
              {money(assignTarget.total)}
            </p>
            <label className="field" style={{ marginTop: 12 }}>
              Approved active riders for this store
              <select value={assignRiderId} onChange={(e) => setAssignRiderId(e.target.value)}>
                <option value="">Select rider</option>
                {storeRiders.map((rider) => (
                  <option key={rider.id} value={rider.id}>
                    {rider.name}
                    {rider.isDelivering ? ' (delivering)' : ''}
                    {rider.currentOrderNumber ? ` · ${rider.currentOrderNumber}` : ''}
                  </option>
                ))}
              </select>
            </label>
            {storeRiders.length === 0 ? (
              <p className="sub">No active approved riders for this pharmacy.</p>
            ) : null}
            <div className="modal-actions">
              <button className="btn-soft" type="button" onClick={() => setAssignOpen(false)}>
                Cancel
              </button>
              <button
                className="btn"
                type="button"
                disabled={
                  assignBusy ||
                  !assignRiderId ||
                  !canAssignOrReassignRider(assignTarget) ||
                  assignRiderId === (assignTarget.riderId || '')
                }
                onClick={() => void confirmAssign()}
              >
                Confirm {assignTarget.riderId ? 'reassignment' : 'assignment'}
              </button>
            </div>
          </>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(confirmAction)}
        title={
          confirmAction === 'approve'
            ? 'Approve rider?'
            : confirmAction === 'reject'
              ? 'Reject rider?'
              : 'Change availability?'
        }
        onClose={() => setConfirmAction(null)}
      >
        <p className="sub">
          {confirmAction === 'approve'
            ? `${selected?.name} will be able to sign in and receive deliveries for the selected store.`
            : confirmAction === 'reject'
              ? `${selected?.name} will be blocked from signing in.`
              : `${selected?.name} will be marked ${selected?.active ? 'inactive' : 'active'}.`}
        </p>
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={() => setConfirmAction(null)}>
            Cancel
          </button>
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={() =>
              void (confirmAction === 'approve'
                ? runApprove()
                : confirmAction === 'reject'
                  ? runReject()
                  : runToggleActive())
            }
          >
            Confirm
          </button>
        </div>
      </Modal>
    </>
  )
}

function LayoutIcon(props: { size?: number }) {
  return <ClipboardList {...props} />
}

function OverviewSection({
  stats,
  boardGroups,
  loading,
  error,
  onOpenRiders,
  onOpenBoard,
  onRetry,
}: {
  stats: {
    total: number
    pending: number
    approved: number
    rejected: number
    delivering: number
    available: number
  }
  boardGroups: Record<DeliveryBoardColumn, AdminOrder[]>
  loading: boolean
  error: string
  onOpenRiders: (filter: RiderFilter) => void
  onOpenBoard: () => void
  onRetry: () => void
}) {
  if (loading) return <div className="empty">Loading dashboard…</div>
  if (error) {
    return (
      <div className="empty">
        <p className="sub" style={{ color: 'var(--bad)' }}>
          {error}
        </p>
        <button className="btn-soft" type="button" onClick={onRetry}>
          Try again
        </button>
      </div>
    )
  }

  const cards = [
    { label: 'Total riders', value: stats.total, action: () => onOpenRiders('all') },
    { label: 'Pending approval', value: stats.pending, action: () => onOpenRiders('pending') },
    { label: 'Approved', value: stats.approved, action: () => onOpenRiders('approved') },
    { label: 'Rejected', value: stats.rejected, action: () => onOpenRiders('rejected') },
    { label: 'Currently delivering', value: stats.delivering, action: onOpenBoard },
    { label: 'Available', value: stats.available, action: () => onOpenRiders('available') },
  ]

  return (
    <>
      <div className="split-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12 }}>
        {cards.map((card) => (
          <button
            key={card.label}
            type="button"
            className="card"
            style={{ textAlign: 'left', cursor: 'pointer' }}
            onClick={card.action}
          >
            <div className="sub">{card.label}</div>
            <div style={{ fontSize: 28, fontWeight: 800, marginTop: 6 }}>{card.value}</div>
          </button>
        ))}
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="block-head">
          <h3>Orders needing attention</h3>
          <button className="btn-soft" type="button" onClick={onOpenBoard}>
            Open board
          </button>
        </div>
        <div className="btn-row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <span className="count-pill">Awaiting {boardGroups.awaiting.length}</span>
          <span className="count-pill">Assigned {boardGroups.assigned.length}</span>
          <span className="count-pill">In transit {boardGroups.in_transit.length}</span>
          <span className="count-pill">Needs attention {boardGroups.reassign.length}</span>
        </div>
      </div>
    </>
  )
}

function AssignmentsSection({
  orders,
  onAssign,
}: {
  orders: AdminOrder[]
  onAssign: (order: AdminOrder) => void
}) {
  const [filter, setFilter] = useState<'all' | 'unassigned' | 'assigned' | 'progress' | 'delivered'>('unassigned')

  const rows = useMemo(() => {
    return orders.filter((order) => {
      if (filter === 'unassigned') return needsRiderAssignment(order)
      if (filter === 'assigned') return order.status === 'placed' && Boolean(order.riderId)
      if (filter === 'progress') {
        return order.status === 'preparing' || order.status === 'out_for_delivery'
      }
      if (filter === 'delivered') return order.status === 'delivered'
      return true
    })
  }, [orders, filter])

  return (
    <>
      <div className="btn-row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
        {(
          [
            ['unassigned', 'Unassigned'],
            ['assigned', 'Assigned'],
            ['progress', 'In progress'],
            ['delivered', 'Delivered'],
            ['all', 'All delivery'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={filter === id ? 'btn-dark' : 'btn-soft'}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {rows.length === 0 ? <div className="empty">No orders in this assignment view.</div> : null}

      {rows.length > 0 ? (
        <div className="card table-wrap">
          <table className="table-static">
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Store</th>
                <th>Address</th>
                <th>Total</th>
                <th>Payment</th>
                <th>Rider</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((order) => (
                <tr key={order.id}>
                  <td>
                    <strong>{order.id}</strong>
                  </td>
                  <td>
                    {order.customerName}
                    <div className="sub">{order.customerPhone || '—'}</div>
                  </td>
                  <td>{order.pharmacyName}</td>
                  <td>{order.addressLine || '—'}</td>
                  <td>{money(order.total)}</td>
                  <td>
                    {order.paymentLabel || '—'}
                    <div className="sub">{order.paymentStatus || ''}</div>
                  </td>
                  <td>{order.riderName || 'Unassigned'}</td>
                  <td>
                    <span className={statusBadgeClass(order.status)}>{orderLabel(order.status)}</span>
                  </td>
                  <td>
                    {canAssignOrReassignRider(order) ? (
                      <button className="btn-soft" type="button" onClick={() => onAssign(order)}>
                        {order.riderId ? 'Reassign' : 'Assign'}
                      </button>
                    ) : (
                      <span className="sub">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  )
}

function BoardSection({
  boardGroups,
  boardFilter,
  setBoardFilter,
  onAssign,
}: {
  boardGroups: Record<DeliveryBoardColumn, AdminOrder[]>
  boardFilter: DeliveryBoardColumn | 'all'
  setBoardFilter: (value: DeliveryBoardColumn | 'all') => void
  onAssign: (order: AdminOrder) => void
}) {
  const columns =
    boardFilter === 'all' ? BOARD_COLUMNS : BOARD_COLUMNS.filter((column) => column.id === boardFilter)

  return (
    <>
      <div className="btn-row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={boardFilter === 'all' ? 'btn-dark' : 'btn-soft'}
          onClick={() => setBoardFilter('all')}
        >
          All columns
        </button>
        {BOARD_COLUMNS.map((column) => (
          <button
            key={column.id}
            type="button"
            className={boardFilter === column.id ? 'btn-dark' : 'btn-soft'}
            onClick={() => setBoardFilter(column.id)}
          >
            {column.title}
            <span className="count-pill" style={{ marginLeft: 8 }}>
              {boardGroups[column.id].length}
            </span>
          </button>
        ))}
      </div>

      <div className="board-grid">
        {columns.map((column) => (
          <div key={column.id} className="board-column">
            <div className="block-head">
              <div>
                <h3>{column.title}</h3>
                <p className="sub" style={{ margin: '4px 0 0' }}>
                  {column.hint}
                </p>
              </div>
              <span className="count-pill">{boardGroups[column.id].length}</span>
            </div>
            {boardGroups[column.id].length === 0 ? (
              <p className="sub">No orders</p>
            ) : (
              <div style={{ display: 'grid', gap: 8 }}>
                {boardGroups[column.id].slice(0, 12).map((order) => (
                  <div key={order.id} className="board-order-card">
                    <strong>{order.id}</strong>
                    <div className="sub">
                      {order.customerName} · {order.pharmacyName}
                    </div>
                    <div className="sub">{order.riderName || 'No rider'} · {orderLabel(order.status)}</div>
                    {canAssignOrReassignRider(order) ? (
                      <button
                        className="btn-soft"
                        type="button"
                        style={{ marginTop: 8 }}
                        onClick={() => onAssign(order)}
                      >
                        {order.riderId ? 'Reassign' : 'Assign'}
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  )
}

function ExceptionsSection({
  rows,
  loading,
  error,
  onRetry,
  onAssign,
  onAcknowledge,
}: {
  rows: DeliveryExceptionRow[]
  loading: boolean
  error: string
  onRetry: () => void
  onAssign: (row: DeliveryExceptionRow) => void
  onAcknowledge: (row: DeliveryExceptionRow) => void
}) {
  return (
    <>
      <div className="block-head" style={{ marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0 }}>Delivery exceptions</h3>
          <p className="sub" style={{ margin: '4px 0 0' }}>
            Issues reported by riders. Acknowledge or reassign — never auto-marks delivered.
          </p>
        </div>
        <button className="btn-soft" type="button" onClick={onRetry}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>
      {loading ? <div className="empty">Loading exceptions…</div> : null}
      {!loading && error ? (
        <div className="empty">
          <p className="sub" style={{ color: 'var(--bad)' }}>
            {error}
          </p>
          <button className="btn-soft" type="button" onClick={onRetry}>
            Try again
          </button>
        </div>
      ) : null}
      {!loading && !error && rows.length === 0 ? (
        <div className="empty">No delivery exceptions recorded.</div>
      ) : null}
      {!loading && !error && rows.length > 0 ? (
        <div className="card table-wrap">
          <table className="table-static">
            <thead>
              <tr>
                <th>When</th>
                <th>Order</th>
                <th>Rider</th>
                <th>Customer</th>
                <th>Issue</th>
                <th>Order status</th>
                <th>Resolution</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{formatWhen(row.createdAt)}</td>
                  <td>
                    <strong>{row.orderNumber}</strong>
                    <div className="sub">{row.addressLine || '—'}</div>
                  </td>
                  <td>{row.riderName || row.actor || '—'}</td>
                  <td>
                    {row.customerName}
                    <div className="sub">{row.customerPhone || '—'}</div>
                  </td>
                  <td>{row.detail}</td>
                  <td>
                    <span className={statusBadgeClass(row.orderStatus)}>{row.orderStatus}</span>
                  </td>
                  <td>
                    {row.resolution ? (
                      <>
                        <span className="tag on">{row.resolution.status}</span>
                        <div className="sub">
                          {row.resolution.actor}: {row.resolution.reason}
                        </div>
                      </>
                    ) : (
                      <span className="tag">open</span>
                    )}
                  </td>
                  <td>
                    <div className="btn-row" style={{ flexWrap: 'wrap' }}>
                      {!row.resolution ? (
                        <button
                          className="btn-soft"
                          type="button"
                          onClick={() => onAcknowledge(row)}
                        >
                          Acknowledge
                        </button>
                      ) : null}
                      {['placed', 'preparing', 'out_for_delivery'].includes(row.orderStatus) ? (
                        <button
                          className="btn-soft"
                          type="button"
                          onClick={() => onAssign(row)}
                        >
                          Reassign
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  )
}
function CodSection({
  orders,
  query,
  setQuery,
  submissions,
  submissionsLoading,
  submissionsError,
  canDecide,
  onRetrySubmissions,
  onReconcile,
  onReject,
}: {
  orders: AdminOrder[]
  query: string
  setQuery: (value: string) => void
  submissions: CodSubmissionRow[]
  submissionsLoading: boolean
  submissionsError: string
  canDecide: boolean
  onRetrySubmissions: () => void
  onReconcile: (row: CodSubmissionRow) => void
  onReject: (row: CodSubmissionRow) => void
}) {
  return (
    <>
      <div className="block-head" style={{ marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0 }}>Cash submissions</h3>
          <p className="sub" style={{ margin: '4px 0 0' }}>
            Rider handovers of collected COD. Verify amounts explicitly — nothing auto-reconciles.
          </p>
        </div>
        <button className="btn-soft" type="button" onClick={onRetrySubmissions}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>
      {submissionsLoading ? <div className="empty">Loading submissions…</div> : null}
      {!submissionsLoading && submissionsError ? (
        <div className="empty">
          <p className="sub" style={{ color: 'var(--bad)' }}>
            {submissionsError}
          </p>
          <button className="btn-soft" type="button" onClick={onRetrySubmissions}>
            Try again
          </button>
        </div>
      ) : null}
      {!submissionsLoading && !submissionsError && submissions.length === 0 ? (
        <div className="empty">No COD cash submissions yet.</div>
      ) : null}
      {!submissionsLoading && !submissionsError && submissions.length > 0 ? (
        <div className="card table-wrap" style={{ marginBottom: 20 }}>
          <table className="table-static">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Rider</th>
                <th>Orders</th>
                <th>Submitted</th>
                <th>Verified</th>
                <th>Discrepancy</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {submissions.map((row) => (
                <tr key={row.id}>
                  <td>
                    <strong>{row.reference}</strong>
                    <div className="sub">{formatWhen(row.createdAt)}</div>
                  </td>
                  <td>
                    {row.riderName}
                    <div className="sub">{row.storeName || ''}</div>
                  </td>
                  <td>{row.orderNumbers.join(', ')}</td>
                  <td>{money(row.amount)}</td>
                  <td>
                    {row.reconciliation ? money(row.reconciliation.verifiedAmount) : '—'}
                  </td>
                  <td>
                    {row.reconciliation ? money(row.reconciliation.discrepancy) : money(row.outstanding)}
                  </td>
                  <td>
                    <span
                      className={
                        row.status === 'reconciled'
                          ? 'tag on'
                          : row.status === 'rejected'
                            ? 'tag'
                            : 'tag'
                      }
                    >
                      {row.status}
                    </span>
                    {row.reconciliation ? (
                      <div className="sub">
                        {row.reconciliation.status}
                        {row.reconciliation.note
                          ? ` · ${row.reconciliation.note}`
                          : ''}
                      </div>
                    ) : null}
                  </td>
                  <td>
                    {row.status === 'pending' && canDecide ? (
                      <div className="btn-row" style={{ flexWrap: 'wrap' }}>
                        <button className="btn-soft" type="button" onClick={() => onReconcile(row)}>
                          Reconcile
                        </button>
                        <button className="btn-soft" type="button" onClick={() => onReject(row)}>
                          Reject
                        </button>
                      </div>
                    ) : row.status === 'pending' && !canDecide ? (
                      <span className="sub">View only — manager/admin required</span>
                    ) : (
                      <span className="sub">
                        {row.status === 'rejected' && row.reconciliation?.note
                          ? row.reconciliation.note
                          : '—'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="toolbar" style={{ marginBottom: 16 }}>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search COD by order, customer, rider…"
        />
        <span className="count-pill">{orders.length} COD orders</span>
      </div>
      {orders.length === 0 ? <div className="empty">No COD delivery orders in the current snapshot.</div> : null}
      {orders.length > 0 ? (
        <div className="card table-wrap">
          <table className="table-static">
            <thead>
              <tr>
                <th>Order</th>
                <th>Expected</th>
                <th>Collected</th>
                <th>Status</th>
                <th>Collected at</th>
                <th>Rider</th>
                <th>Customer</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const expected = order.codExpectedAmount ?? order.total
                const collected = order.codCollectedAmount
                const collectedOk = collected != null && Number(collected) > 0
                return (
                  <tr key={order.id}>
                    <td>
                      <strong>{order.id}</strong>
                      <div className="sub">{orderLabel(order.status)}</div>
                    </td>
                    <td>{money(expected)}</td>
                    <td>{collectedOk ? money(collected!) : '—'}</td>
                    <td>
                      <span className={collectedOk ? 'tag on' : 'tag'}>
                        {collectedOk ? 'Collected' : 'Pending collection'}
                      </span>
                    </td>
                    <td>{order.codCollectedAt ? formatWhen(order.codCollectedAt) : '—'}</td>
                    <td>{order.riderName || '—'}</td>
                    <td>{order.customerName}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  )
}

function RiderDetailBody({
  rider,
  orders,
  loading,
  pharmacies,
  approveStoreId,
  setApproveStoreId,
  makePrimary,
  setMakePrimary,
  rejectReason,
  setRejectReason,
  busy,
  onPreview,
  onAskApprove,
  onAskReject,
  onAskToggle,
}: {
  rider: AdminRider
  orders: RiderOrderHistoryItem[]
  loading: boolean
  pharmacies: { id: string; name: string }[]
  approveStoreId: string
  setApproveStoreId: (value: string) => void
  makePrimary: boolean
  setMakePrimary: (value: boolean) => void
  rejectReason: string
  setRejectReason: (value: string) => void
  busy: boolean
  onPreview: (title: string, url?: string) => void
  onAskApprove: () => void
  onAskReject: () => void
  onAskToggle: () => void
}) {
  const completed = orders.filter((order) => order.status === 'delivered')
  const rejected = orders.filter((order) =>
    order.activities.some((item) => item.label.toLowerCase().includes('reject')),
  )
  const codHistory = orders.filter(
    (order) =>
      (order.paymentLabel || '').toLowerCase().includes('cod') ||
      (order.paymentLabel || '').toLowerCase().includes('cash'),
  )

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="split-2">
        <div>
          <div className="sub">Email</div>
          <div>{rider.email || '—'}</div>
          <div className="sub" style={{ marginTop: 8 }}>
            Phone
          </div>
          <div>{rider.phone || '—'}</div>
          <div className="sub" style={{ marginTop: 8 }}>
            Vehicle
          </div>
          <div>{rider.vehicle || '—'}</div>
        </div>
        <div>
          <div className="sub">Store</div>
          <div>{rider.storeName || rider.preferredStoreName || '—'}</div>
          <div className="sub" style={{ marginTop: 8 }}>
            Approval
          </div>
          <div>{approvalLabel(rider.approvalStatus)}</div>
          <div className="sub" style={{ marginTop: 8 }}>
            Availability
          </div>
          <div>
            {rider.approvalStatus !== 'approved'
              ? '—'
              : rider.active
                ? rider.isDelivering
                  ? 'Delivering'
                  : 'Available'
                : 'Inactive'}
          </div>
        </div>
      </div>

      <div>
        <h4 style={{ margin: '0 0 8px' }}>Registration documents</h4>
        <div className="btn-row" style={{ flexWrap: 'wrap' }}>
          <button className="btn-soft" type="button" onClick={() => onPreview('National ID', rider.idDocumentUrl)}>
            <FileText size={14} /> ID document
          </button>
          <button
            className="btn-soft"
            type="button"
            onClick={() => onPreview('Driving license', rider.licenseDocumentUrl)}
          >
            <FileText size={14} /> License
          </button>
          <button
            className="btn-soft"
            type="button"
            onClick={() => onPreview('Vehicle document', rider.vehicleDocumentUrl)}
          >
            <FileText size={14} /> Vehicle
          </button>
        </div>
      </div>

      <div>
        <h4 style={{ margin: '0 0 8px' }}>Current assignment</h4>
        <p className="sub">
          {rider.currentOrderNumber
            ? `${rider.currentOrderNumber} · ${rider.currentOrderStatus}${
                rider.currentOrderAddress ? ` · ${rider.currentOrderAddress}` : ''
              }`
            : 'No open delivery assignment'}
        </p>
      </div>

      <div>
        <h4 style={{ margin: '0 0 8px' }}>Last GPS</h4>
        {(() => {
          const gps = locationFreshnessLabel(rider.lastLocationAt, rider.lastLat, rider.lastLng)
          return (
            <>
              <span className={gps.tone === 'on' ? 'tag on' : gps.tone === 'warn' ? 'tag' : 'tag off'}>
                {gps.label}
              </span>
              <p className="sub" style={{ marginTop: 6 }}>
                {rider.lastLat != null && rider.lastLng != null
                  ? `${rider.lastLat.toFixed(5)}, ${rider.lastLng.toFixed(5)}`
                  : 'No coordinates recorded'}
                {rider.lastLocationAt ? ` · ${formatWhen(rider.lastLocationAt)}` : ''}
              </p>
            </>
          )
        })()}
      </div>

      {rider.approvalStatus === 'pending' ? (
        <div className="card" style={{ padding: 12 }}>
          <label className="field">
            Assign pharmacy on approval
            <select value={approveStoreId} onChange={(e) => setApproveStoreId(e.target.value)}>
              <option value="">Select store</option>
              {pharmacies.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </label>
          <label
            className="field"
            style={{ marginTop: 8, display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <input type="checkbox" checked={makePrimary} onChange={(e) => setMakePrimary(e.target.checked)} />
            Make primary rider for this store
          </label>
          <label className="field" style={{ marginTop: 8 }}>
            Rejection reason
            <textarea rows={2} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
          </label>
          <div className="btn-row" style={{ marginTop: 10 }}>
            <button className="btn" type="button" disabled={busy} onClick={onAskApprove}>
              <Check size={14} /> Approve
            </button>
            <button className="btn-soft" type="button" disabled={busy} onClick={onAskReject}>
              <X size={14} /> Reject
            </button>
          </div>
        </div>
      ) : null}

      {rider.approvalStatus === 'approved' ? (
        <div className="btn-row">
          <button className="btn-soft" type="button" disabled={busy} onClick={onAskToggle}>
            {rider.active ? 'Set inactive' : 'Set active'}
          </button>
        </div>
      ) : null}

      {rider.approvalStatus === 'rejected' ? (
        <p className="sub">Rejected reason: {rider.rejectedReason || '—'}</p>
      ) : null}

      <div>
        <h4 style={{ margin: '0 0 8px' }}>Delivery history</h4>
        {loading ? <p className="sub">Loading history…</p> : null}
        {!loading && orders.length === 0 ? <p className="sub">No assigned orders yet.</p> : null}
        {!loading && orders.length > 0 ? (
          <div className="table-wrap">
            <table className="table-static">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Status</th>
                  <th>Customer</th>
                  <th>Total</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {orders.slice(0, 20).map((order) => (
                  <tr key={order.number}>
                    <td>{order.number}</td>
                    <td>{orderLabel(order.status)}</td>
                    <td>{order.customerName}</td>
                    <td>{money(order.total)}</td>
                    <td>{formatWhen(order.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <p className="sub" style={{ marginTop: 8 }}>
          Completed {completed.length} · Rejected assignment signals {rejected.length} · COD-linked {codHistory.length}
        </p>
      </div>

      {codHistory.some((order) => order.codCollectedAmount != null) ? (
        <div>
          <h4 style={{ margin: '0 0 8px' }}>COD collections</h4>
          <div className="table-wrap">
            <table className="table-static">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Expected</th>
                  <th>Collected</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {codHistory.map((order) => (
                  <tr key={`cod-${order.number}`}>
                    <td>{order.number}</td>
                    <td>{order.codExpectedAmount != null ? money(order.codExpectedAmount) : '—'}</td>
                    <td>{order.codCollectedAmount != null ? money(order.codCollectedAmount) : '—'}</td>
                    <td>{order.codCollectedAt ? formatWhen(order.codCollectedAt) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  )
}
