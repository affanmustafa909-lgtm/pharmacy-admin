import { useEffect, useMemo, useState } from 'react'
import { MapPin, Pencil, Phone, Star } from 'lucide-react'
import { Modal } from '../components/Modal'
import { Toggle } from '../components/Toggle'
import { useDashboard } from '../context/DashboardContext'
import { money, storeStatusLabel } from '../lib/format'
import {
  googleMapsEmbedUrl,
  googleMapsSearchUrl,
  isPakistanMapPair,
} from '../lib/pakistanMaps'
import { apiFetch, fetchPrivateObjectUrl } from '../services/http'
import type { PharmacyFee, PharmacyLocation, StoreStatus } from '../types'

function normalizeCode(code: string) {
  return code.trim().toUpperCase()
}

function phoneHint(phone: string) {
  if (!phone.trim()) return ''
  return /^\+?[\d\s().-]{7,}$/.test(phone.trim())
    ? ''
    : 'Use digits, spaces, or +country code.'
}

function codeConflict(
  code: string,
  pharmacies: { id: string; code?: string }[],
  ignoreId = '',
) {
  const needle = normalizeCode(code)
  if (!needle) return false

  return pharmacies.some(
    (item) =>
      item.id !== ignoreId &&
      normalizeCode(item.code ?? '') === needle,
  )
}

interface ServiceRow {
  id: string
  name: string
  description: string
  active: boolean
}

interface RuleRow {
  id: string
  kind: string
  label: string
  mode: string
  amount: number
  percentBase: string | null
  deliveryType: string | null
  minDistanceKm?: number | null
  maxDistanceKm?: number | null
  perKmRate?: number | null
  active: boolean
}

interface RiderRow {
  id: string
  name: string
  phone: string
  vehicle: string
  notes: string
  active: boolean
  email?: string
  approvalStatus?: 'pending' | 'approved' | 'rejected'
  idDocumentUrl?: string
  licenseDocumentUrl?: string
  vehicleDocumentUrl?: string
  preferredStoreName?: string | null
  storeId?: string | null
}

async function openPrivateDoc(path?: string) {
  if (!path) return
  const { url } = path.startsWith('http')
    ? { url: path }
    : await fetchPrivateObjectUrl(path)
  window.open(url, '_blank', 'noopener,noreferrer')
}

function percentBaseLabel(base: string | null | undefined) {
  switch (base) {
    case 'PRODUCT_SUBTOTAL':
      return 'product subtotal'
    case 'DELIVERY':
      return 'delivery'
    case 'SERVICE':
      return 'service'
    case 'PRODUCT_AND_DELIVERY':
      return 'products + delivery'
    default:
      return 'selected base'
  }
}

function feeSummary(
  fee: Pick<
    PharmacyFee,
    'label' | 'kind' | 'mode' | 'amount' | 'percentBase' | 'deliveryType' | 'minDistanceKm' | 'maxDistanceKm' | 'perKmRate'
  >,
) {
  const kind =
    fee.kind === 'DELIVERY'
      ? 'Delivery'
      : fee.kind === 'SERVICE'
        ? 'Service'
        : fee.kind

  const perKmSuffix =
    fee.kind === 'DELIVERY' && fee.perKmRate && fee.perKmRate > 0
      ? ` + ${money(fee.perKmRate)}/km`
      : ''

  const amount =
    fee.mode === 'PERCENT'
      ? `${fee.amount}% of ${percentBaseLabel(fee.percentBase)}${perKmSuffix}`
      : `${money(fee.amount)}${perKmSuffix}`

  const distanceRange =
    fee.kind === 'DELIVERY' && (fee.minDistanceKm != null || fee.maxDistanceKm != null)
      ? fee.maxDistanceKm != null
        ? ` · ${fee.minDistanceKm ?? 0}–${fee.maxDistanceKm} km`
        : ` · ${fee.minDistanceKm ?? 0}+ km`
      : ''

  const delivery = `${fee.deliveryType ? ` · ${fee.deliveryType}` : ''}${distanceRange}`

  return {
    kind,
    amount,
    delivery,
    label: fee.label,
  }
}

const emptyCreate = () => ({
  code: '',
  name: '',
  address: '',
  city: '',
  country: 'Pakistan',
  deliveryCities: '',
  openUntil: '9:00 PM',
  phone: '',
  pharmacist: '',
  mapLat: '',
  mapLng: '',
  standardDelivery: '3.50',
  expressDelivery: '6.50',
})

type EditStoreForm = {
  name: string
  address: string
  city: string
  country: string
  deliveryCities: string
  openUntil: string
  phone: string
  pharmacist: string
  pharmacistUserId: string
  mapLat: string
  mapLng: string
  status: StoreStatus
  isOpen: boolean
  acceptingOrders: boolean
  weeklyHours: Record<string, { open: string; close: string } | null>
}

function emptyEditForm(): EditStoreForm {
  return {
    name: '',
    address: '',
    city: '',
    country: 'Pakistan',
    deliveryCities: '',
    openUntil: '9:00 PM',
    phone: '',
    pharmacist: '',
    pharmacistUserId: '',
    mapLat: '',
    mapLng: '',
    status: 'draft',
    isOpen: false,
    acceptingOrders: false,
    weeklyHours: {},
  }
}

function editFormFromStore(store: PharmacyLocation): EditStoreForm {
  return {
    name: store.name ?? '',
    address: store.address ?? '',
    city: store.city ?? '',
    country: store.country?.trim() || 'Pakistan',
    deliveryCities: (store.deliveryCities ?? []).join(', '),
    openUntil: store.openUntil ?? '9:00 PM',
    phone: store.phone ?? '',
    pharmacist: store.pharmacist ?? '',
    pharmacistUserId: (store as PharmacyLocation & { pharmacistUserId?: string | null }).pharmacistUserId ?? '',
    mapLat: store.mapLat != null ? String(store.mapLat) : '',
    mapLng: store.mapLng != null ? String(store.mapLng) : '',
    status: store.status ?? 'active',
    isOpen: Boolean(store.isOpen),
    acceptingOrders: store.acceptingOrders !== false,
    weeklyHours: store.weeklyHours ?? {},
  }
}

function formatCloseAsOpenUntil(close: string): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(close.trim())
  if (!match) return close
  const hour = Number(match[1])
  const minute = match[2]
  const period = hour >= 12 ? 'PM' : 'AM'
  const display = hour % 12 || 12
  return `${display}:${minute} ${period}`
}

const scheduleDays = [
  { key: 'mon', label: 'Monday' },
  { key: 'tue', label: 'Tuesday' },
  { key: 'wed', label: 'Wednesday' },
  { key: 'thu', label: 'Thursday' },
  { key: 'fri', label: 'Friday' },
  { key: 'sat', label: 'Saturday' },
  { key: 'sun', label: 'Sunday' },
]
export function PharmaciesPage() {
  const {
    snapshot,
    setPharmacyOpen,
    createPharmacy,
    deletePharmacy,
    notify,
    reload,
    openStore,
    activeStore,
    activeStoreId,
    go,
    updatePharmacy,
  } = useDashboard()

  const isMainAdmin = snapshot!.admin.roleKey !== 'STAFF'
  const deskStoreId = activeStoreId

  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState(emptyCreate)
  const [editOpen, setEditOpen] = useState(false)
  const [editStoreId, setEditStoreId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<EditStoreForm>(emptyEditForm)
  const [editSaving, setEditSaving] = useState(false)

  const [services, setServices] = useState<ServiceRow[]>([])
  const [rules, setRules] = useState<RuleRow[]>([])
  const [riders, setRiders] = useState<RiderRow[]>([])
  const [pendingRiders, setPendingRiders] = useState<RiderRow[]>([])

  const [serviceName, setServiceName] = useState('')

  const [editingRuleId, setEditingRuleId] = useState<string | null>(null)
  const [rule, setRule] = useState({
    kind: 'DELIVERY',
    label: '',
    mode: 'FIXED',
    amount: '2.00',
    percentBase: 'PRODUCT_SUBTOTAL',
    deliveryType: 'standard',
    minDistanceKm: '0',
    maxDistanceKm: '3',
    perKmRate: '0',
  })

  const [riderForm, setRiderForm] = useState({
    name: '',
    phone: '',
    vehicle: 'Bike',
    notes: '',
  })

  const [areaForm, setAreaForm] = useState({
    city: '',
    country: 'Pakistan',
    maxDeliveryDistanceKm: '30',
    deliveryCities: '',
    mapLat: '',
    mapLng: '',
  })
  const [optionForms, setOptionForms] = useState<
    {
      id: string
      type: string
      label: string
      available: boolean
      fee: string
      etaMinutes: string
      deliveryArea: string
    }[]
  >([])
  const [weeklyHours, setWeeklyHours] = useState<
    Record<string, { open: string; close: string } | null>
  >({})
  const [closedDays, setClosedDays] = useState<string[]>([])
  const [holidayHoursText, setHolidayHoursText] = useState('[]')
  const [holidayDate, setHolidayDate] = useState('')
  const [holidayClosed, setHolidayClosed] = useState(true)
  const [holidayOpen, setHolidayOpen] = useState('10:00')
  const [holidayClose, setHolidayClose] = useState('16:00')
  const [showRawHolidayJson, setShowRawHolidayJson] = useState(false)
  const [storeTeam, setStoreTeam] = useState<Array<{ userId: string; name: string; email: string; deskRole: string }>>([])

  useEffect(() => {
    if (!editStoreId) {
      setStoreTeam([])
      return
    }
    let cancelled = false
    apiFetch(`/admin/stores/${encodeURIComponent(editStoreId)}/team`)
      .then((res) => {
        if (cancelled) return
        const members = ((res as { members?: Array<{ userId: string; name: string; email: string; deskRole: string }> }).members) ?? []
        setStoreTeam(members.filter((m) => ['PHARMACIST', 'STORE_MANAGER', 'OWNER'].includes(m.deskRole)))
      })
      .catch(() => {
        if (!cancelled) setStoreTeam([])
      })
    return () => {
      cancelled = true
    }
  }, [editStoreId])

  useEffect(() => {
    if (!activeStore) return
    setAreaForm({
      city: activeStore.city ?? '',
      country: activeStore.country?.trim() || 'Pakistan',
      maxDeliveryDistanceKm: String(activeStore.maxDeliveryDistanceKm ?? 30),
      deliveryCities: (activeStore.deliveryCities ?? []).join(', '),
      mapLat: activeStore.mapLat != null ? String(activeStore.mapLat) : '',
      mapLng: activeStore.mapLng != null ? String(activeStore.mapLng) : '',
    })
    setOptionForms(
      (activeStore.deliveryOptions ?? []).map((option) => ({
        id: option.id,
        type: option.type,
        label: option.label,
        available: option.available,
        fee: String(option.fee),
        etaMinutes: String(option.etaMinutes),
        deliveryArea: option.deliveryArea ?? '',
      })),
    )
  }, [
    activeStore?.id,
    activeStore?.city,
    activeStore?.country,
    activeStore?.maxDeliveryDistanceKm,
    activeStore?.deliveryCities,
    activeStore?.mapLat,
    activeStore?.mapLng,
    activeStore?.deliveryOptions,
  ])

  useEffect(() => {
    if (!activeStore) return
    setWeeklyHours(activeStore.weeklyHours ?? {})
    setClosedDays(activeStore.closedDays ?? [])
    setHolidayHoursText(JSON.stringify(activeStore.holidayHours ?? [], null, 2))
  }, [activeStore?.id])
  const [storeQuery, setStoreQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StoreStatus | 'all'>('all')
  const [saveAsDraft, setSaveAsDraft] = useState(true)

  async function refreshPendingRiders() {
    const payload = (await apiFetch('/admin/riders?pending=1')) as {
      riders: RiderRow[]
    }
    setPendingRiders(payload.riders)
  }

  useEffect(() => {
    let cancel = false
    void apiFetch('/admin/riders?pending=1')
      .then((payload) => {
        if (cancel) return
        setPendingRiders((payload as { riders: RiderRow[] }).riders)
      })
      .catch(() => undefined)
    return () => {
      cancel = true
    }
  }, [deskStoreId])

  useEffect(() => {
    if (!deskStoreId) return

    let cancel = false

    Promise.all([
      apiFetch(`/admin/services?storeId=${encodeURIComponent(deskStoreId)}`),
      apiFetch(`/admin/riders?storeId=${encodeURIComponent(deskStoreId)}`),
    ])
      .then(([servicesPayload, ridersPayload]) => {
        if (cancel) return

        const data = servicesPayload as {
          services: ServiceRow[]
          rules: RuleRow[]
        }

        setServices(data.services)
        setRules(data.rules)

        setRiders(
          (ridersPayload as { riders: RiderRow[] }).riders,
        )
      })
      .catch((error: unknown) =>
        notify(
          error instanceof Error
            ? error.message
            : 'Could not load delivery setup',
        ),
      )

    return () => {
      cancel = true
    }
  }, [deskStoreId, notify])

  async function refresh() {
    if (!deskStoreId) return

    const [data, ridersPayload] = await Promise.all([
      apiFetch(
        `/admin/services?storeId=${encodeURIComponent(deskStoreId)}`,
      ) as Promise<{
        services: ServiceRow[]
        rules: RuleRow[]
      }>,

      apiFetch(
        `/admin/riders?storeId=${encodeURIComponent(deskStoreId)}`,
      ) as Promise<{ riders: RiderRow[] }>,
    ])

    setServices(data.services)
    setRules(data.rules)
    setRiders(ridersPayload.riders)

    await reload()
  }

  async function refreshRiders() {
    if (!deskStoreId) return

    const ridersPayload = (await apiFetch(
      `/admin/riders?storeId=${encodeURIComponent(deskStoreId)}`,
    )) as { riders: RiderRow[] }

    setRiders(ridersPayload.riders)
  }

  const listedStores = useMemo(() => {
    const q = storeQuery.trim().toLowerCase()

    return snapshot!.pharmacies.filter((item) => {
      const status = item.status ?? 'active'

      if (statusFilter !== 'all' && status !== statusFilter) {
        return false
      }

      if (!q) return true

      return `${item.name} ${item.code ?? ''} ${item.address}`
        .toLowerCase()
        .includes(q)
    })
  }, [snapshot, storeQuery, statusFilter])

  const createCodeTaken = codeConflict(
    createForm.code,
    snapshot!.pharmacies,
  )

  const createPhoneIssue = phoneHint(createForm.phone)
  const editPhoneIssue = phoneHint(editForm.phone)

  function openEditStore(store: PharmacyLocation) {
    setEditStoreId(store.id)
    setEditForm(editFormFromStore(store))
    setEditOpen(true)
  }

  async function saveEditStore() {
    if (!editStoreId) return

    if (!editForm.name.trim()) {
      notify('Enter the store name')
      return
    }
    if (editForm.address.trim().length < 5) {
      notify('Enter a full branch address (at least 5 characters)')
      return
    }
    const country = editForm.country.trim() || 'Pakistan'
    if (country.toLowerCase() !== 'pakistan' && country.toLowerCase() !== 'pk') {
      notify('Country must be Pakistan')
      return
    }
    if (editPhoneIssue) {
      notify(editPhoneIssue)
      return
    }

    const latRaw = editForm.mapLat.trim()
    const lngRaw = editForm.mapLng.trim()
    if ((latRaw && !lngRaw) || (!latRaw && lngRaw)) {
      notify('Enter both map latitude and longitude, or clear both')
      return
    }
    let mapLat: number | null = null
    let mapLng: number | null = null
    if (latRaw || lngRaw) {
      mapLat = Number(latRaw)
      mapLng = Number(lngRaw)
      if (!isPakistanMapPair(mapLat, mapLng)) {
        notify(
          'Map pin must be inside Pakistan (lat 23.6–37.2, lng 60.85–77.15), or cleared',
        )
        return
      }
    }

    const deliveryCities = editForm.deliveryCities
      .split(/[,;/|]+/)
      .map((part) => part.trim())
      .filter(Boolean)

    const weeklyHours: Record<string, { open: string; close: string } | null> = {}
    for (const day of scheduleDays) {
      const row = editForm.weeklyHours[day.key]
      if (!row?.open?.trim() || !row?.close?.trim()) {
        weeklyHours[day.key] = null
        continue
      }
      weeklyHours[day.key] = {
        open: row.open.trim(),
        close: row.close.trim(),
      }
    }

    const closes = Object.values(weeklyHours)
      .map((row) => row?.close)
      .filter((value): value is string => Boolean(value))
    const openUntil =
      editForm.openUntil.trim() ||
      (closes.length ? formatCloseAsOpenUntil(closes[closes.length - 1]) : '9:00 PM')

    setEditSaving(true)
    try {
      const ok = await updatePharmacy(editStoreId, {
        name: editForm.name.trim(),
        address: editForm.address.trim(),
        city: editForm.city.trim(),
        country,
        phone: editForm.phone.trim(),
        pharmacist: editForm.pharmacist.trim(),
        pharmacistUserId: editForm.pharmacistUserId.trim() || null,
        openUntil,
        deliveryCities,
        mapLat,
        mapLng,
        status: editForm.status,
        isOpen: editForm.isOpen,
        acceptingOrders: editForm.acceptingOrders,
        weeklyHours,
      })
      if (!ok) return
      if (mapLat == null || mapLng == null) {
        notify(
          'Saved in Admin. Customer app will hide this store until a verified Pakistan map pin (lat + lng) is set.',
        )
      }
      setEditOpen(false)
      setEditStoreId(null)
      await reload()
    } finally {
      setEditSaving(false)
    }
  }

  async function setStoreStatus(
    id: string,
    status: StoreStatus,
    acceptingOrders?: boolean,
  ) {
    await updatePharmacy(id, {
      status,
      acceptingOrders,
    })

    await reload()
  }

  const editStoreModal = (
    <Modal
      open={editOpen}
      title="Edit store"
      subtitle="Update verified branch details. Leave map fields empty until a real Pakistan pin is confirmed — do not invent coordinates."
      onClose={() => {
        if (editSaving) return
        setEditOpen(false)
        setEditStoreId(null)
      }}
    >
      <label className="field">
        Store name
        <input
          value={editForm.name}
          onChange={(event) =>
            setEditForm({ ...editForm, name: event.target.value })
          }
        />
      </label>

      <label className="field">
        Full branch address
        <input
          value={editForm.address}
          onChange={(event) =>
            setEditForm({ ...editForm, address: event.target.value })
          }
          placeholder="Verified Pakistan street address"
        />
      </label>

      <div className="split-2">
        <label className="field">
          City (Pakistan)
          <input
            value={editForm.city}
            onChange={(event) =>
              setEditForm({ ...editForm, city: event.target.value })
            }
            placeholder="Only if verified"
          />
        </label>
        <label className="field">
          Country
          <input
            value={editForm.country}
            onChange={(event) =>
              setEditForm({ ...editForm, country: event.target.value })
            }
            placeholder="Pakistan"
          />
        </label>
      </div>

      <div className="split-2">
        <label className="field">
          Phone number
          <input
            value={editForm.phone}
            onChange={(event) =>
              setEditForm({ ...editForm, phone: event.target.value })
            }
            placeholder="Verified store phone"
          />
        </label>
        <label className="field">
          Pharmacist / contact
          <input
            value={editForm.pharmacist}
            onChange={(event) =>
              setEditForm({ ...editForm, pharmacist: event.target.value })
            }
          />
        </label>
      </div>

      <label className="field">
        Linked pharmacist user account
        <select
          value={editForm.pharmacistUserId}
          onChange={(event) => {
            const uid = event.target.value
            const found = storeTeam.find((m) => m.userId === uid)
            setEditForm({
              ...editForm,
              pharmacistUserId: uid,
              pharmacist: found ? found.name : editForm.pharmacist,
            })
          }}
        >
          <option value="">Not linked (display name only)</option>
          {storeTeam.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.name} ({m.deskRole}) · {m.email}
            </option>
          ))}
        </select>
      </label>

      {editPhoneIssue ? (
        <p className="sub" style={{ color: 'var(--danger, #c2410c)' }}>
          {editPhoneIssue}
        </p>
      ) : null}

      <div className="split-2">
        <label className="field">
          Map latitude (Pakistan only)
          <input
            value={editForm.mapLat}
            onChange={(event) =>
              setEditForm({ ...editForm, mapLat: event.target.value })
            }
            placeholder="Leave empty until verified"
            inputMode="decimal"
          />
        </label>
        <label className="field">
          Map longitude (Pakistan only)
          <input
            value={editForm.mapLng}
            onChange={(event) =>
              setEditForm({ ...editForm, mapLng: event.target.value })
            }
            placeholder="Leave empty until verified"
            inputMode="decimal"
          />
        </label>
      </div>
      <p className="sub">
        No interactive map picker is available yet. Enter verified Pakistan lat/lng as a pair, or clear both.
        Generic metro pins are not verified branch locations.
      </p>
      {editForm.mapLat.trim() && editForm.mapLng.trim() ? (
        <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
          <a
            className="button ghost"
            href={googleMapsSearchUrl({
              lat: Number(editForm.mapLat),
              lng: Number(editForm.mapLng),
            })}
            target="_blank"
            rel="noreferrer"
          >
            Open in Google Maps (Pakistan)
          </a>
          <iframe
            title="Pakistan Google Maps preview"
            src={googleMapsEmbedUrl({
              lat: Number(editForm.mapLat),
              lng: Number(editForm.mapLng),
            })}
            style={{ width: '100%', height: 220, border: 0, borderRadius: 12 }}
          />
        </div>
      ) : (
        <a
          className="button ghost"
          href={googleMapsSearchUrl({
            address: [editForm.address, editForm.city, 'Pakistan'].filter(Boolean).join(', '),
          })}
          target="_blank"
          rel="noreferrer"
          style={{ marginBottom: 12 }}
        >
          Search address on Google Maps (Pakistan)
        </a>
      )}

      <label className="field">
        Delivery cities (comma-separated)
        <input
          value={editForm.deliveryCities}
          onChange={(event) =>
            setEditForm({ ...editForm, deliveryCities: event.target.value })
          }
          placeholder="Only cities this branch actually delivers to"
        />
      </label>

      <label className="field">
        Open until
        <input
          value={editForm.openUntil}
          onChange={(event) =>
            setEditForm({ ...editForm, openUntil: event.target.value })
          }
          placeholder="9:00 PM"
        />
      </label>

      <div className="block-head mt">
        <h2>Weekly hours</h2>
        <span className="count-pill">Asia/Karachi</span>
      </div>
      <p className="sub">
        Opening time included; closing time excluded. Leave a day blank for no weekly restriction.
      </p>
      <div className="stack">
        {scheduleDays.map((day) => {
          const row = editForm.weeklyHours[day.key]
          return (
            <div className="split-2" key={day.key}>
              <label className="field">
                {day.label} open
                <input
                  type="time"
                  value={row?.open ?? ''}
                  onChange={(event) =>
                    setEditForm({
                      ...editForm,
                      weeklyHours: {
                        ...editForm.weeklyHours,
                        [day.key]: {
                          open: event.target.value,
                          close: row?.close ?? '',
                        },
                      },
                    })
                  }
                />
              </label>
              <label className="field">
                {day.label} close
                <input
                  type="time"
                  value={row?.close ?? ''}
                  onChange={(event) =>
                    setEditForm({
                      ...editForm,
                      weeklyHours: {
                        ...editForm.weeklyHours,
                        [day.key]: {
                          open: row?.open ?? '',
                          close: event.target.value,
                        },
                      },
                    })
                  }
                />
              </label>
            </div>
          )
        })}
      </div>

      <label className="field mt">
        Store status
        <select
          value={editForm.status}
          onChange={(event) =>
            setEditForm({
              ...editForm,
              status: event.target.value as StoreStatus,
            })
          }
        >
          <option value="active">Active</option>
          <option value="draft">Draft</option>
          <option value="paused">Paused</option>
          <option value="archived">Archived</option>
        </select>
      </label>

      <div className="inline-actions mt">
        <Toggle
          on={editForm.isOpen}
          label="Store open"
          onClick={() =>
            setEditForm({
              ...editForm,
              isOpen: !editForm.isOpen,
              acceptingOrders: !editForm.isOpen
                ? editForm.acceptingOrders
                : false,
            })
          }
        />
        <Toggle
          on={editForm.acceptingOrders}
          label="Accepting orders"
          onClick={() =>
            setEditForm({
              ...editForm,
              acceptingOrders: !editForm.acceptingOrders,
            })
          }
        />
      </div>

      <div className="modal-actions">
        <button
          className="btn-soft"
          type="button"
          disabled={editSaving}
          onClick={() => {
            setEditOpen(false)
            setEditStoreId(null)
          }}
        >
          Cancel
        </button>
        <button
          className="btn-dark"
          type="button"
          disabled={editSaving}
          onClick={() => void saveEditStore()}
        >
          {editSaving ? 'Saving…' : 'Save store'}
        </button>
      </div>
    </Modal>
  )

  if (activeStore && deskStoreId) {
    const productCount = snapshot!.medicines.filter(
      (med) => med.storeId === deskStoreId,
    ).length

    const lowStock = snapshot!.medicines.filter(
      (med) =>
        med.storeId === deskStoreId &&
        med.lowStockAlerts &&
        med.stock <= snapshot!.settings.lowStockThreshold,
    ).length

    return (
      <>
        <div className="page-head">
          <div>
            <h1>Delivery</h1>

            <p className="sub">
              <strong>{activeStore.code ?? '—'}</strong>
              {' · '}
              {activeStore.name}
              {' · riders, fees, and open hours · '}
              {productCount} products
              {lowStock ? ` · ${lowStock} low stock` : ''}
            </p>
          </div>

          <div className="btn-row">
            <span
              className={`tag ${
                activeStore.status === 'paused' ? 'off' : 'on'
              }`}
            >
              {storeStatusLabel(activeStore.status)}
            </span>

            <button
              className="btn-soft"
              type="button"
              onClick={() => go('medicines')}
            >
              Products
            </button>

            <button
              className="btn-soft"
              type="button"
              onClick={() => go('team')}
            >
              Team
            </button>

            <button
              className="btn-soft"
              type="button"
              onClick={() => go('settings')}
            >
              Store details
            </button>
          </div>
        </div>

        <article className="card" style={{ marginBottom: 16 }}>
          <div className="block-head">
            <h2>Pending rider applications</h2>
            <span className="count-pill">{pendingRiders.length} waiting</span>
          </div>
          <p className="sub">
            Review uploaded documents, assign this pharmacy, then approve so the rider can sign in.
          </p>
          {pendingRiders.length === 0 ? (
            <p className="sub">No pending rider applications right now.</p>
          ) : (
            pendingRiders.map((rider) => (
              <div className="fee-row" key={rider.id}>
                <div>
                  <strong>{rider.name}</strong>
                  <p className="sub">
                    {rider.email || 'No email'}
                    {rider.phone ? ` · ${rider.phone}` : ''}
                    {` · ${rider.vehicle}`}
                    {rider.preferredStoreName
                      ? ` · preferred ${rider.preferredStoreName}`
                      : ''}
                  </p>
                  <div className="btn-row" style={{ marginTop: 8 }}>
                    {rider.idDocumentUrl ? (
                      <button
                        className="btn-soft"
                        type="button"
                        onClick={() => void openPrivateDoc(rider.idDocumentUrl)}
                      >
                        ID doc
                      </button>
                    ) : null}
                    {rider.licenseDocumentUrl ? (
                      <button
                        className="btn-soft"
                        type="button"
                        onClick={() => void openPrivateDoc(rider.licenseDocumentUrl)}
                      >
                        License
                      </button>
                    ) : null}
                    {rider.vehicleDocumentUrl ? (
                      <button
                        className="btn-soft"
                        type="button"
                        onClick={() => void openPrivateDoc(rider.vehicleDocumentUrl)}
                      >
                        Vehicle
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="btn-row">
                  <button
                    className="btn"
                    type="button"
                    onClick={() => {
                      void apiFetch(`/admin/riders/${rider.id}/approve`, {
                        method: 'POST',
                        body: JSON.stringify({
                          storeId: deskStoreId,
                          isPrimary: false,
                        }),
                      })
                        .then(refreshPendingRiders)
                        .then(refreshRiders)
                        .then(() => notify(`${rider.name} approved for this store`))
                        .catch((error: unknown) =>
                          notify(
                            error instanceof Error
                              ? error.message
                              : 'Could not approve rider',
                          ),
                        )
                    }}
                  >
                    Approve for this store
                  </button>
                  <button
                    className="btn-soft"
                    type="button"
                    onClick={() => {
                      const reason =
                        window.prompt(
                          'Rejection reason (shown to rider on login)',
                          'Documents were not accepted',
                        ) ?? ''
                      if (!reason.trim()) return
                      void apiFetch(`/admin/riders/${rider.id}/reject`, {
                        method: 'POST',
                        body: JSON.stringify({ reason: reason.trim() }),
                      })
                        .then(refreshPendingRiders)
                        .then(() => notify(`${rider.name} rejected`))
                        .catch((error: unknown) =>
                          notify(
                            error instanceof Error
                              ? error.message
                              : 'Could not reject rider',
                          ),
                        )
                    }}
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))
          )}
        </article>

        <section className="split-2">
          <article className="card">
            <div className="block-head">
              <h2>Riders</h2>

              <span className="count-pill">
                {riders.filter((item) => item.active).length} active
                {' · '}
                {riders.length} total
              </span>
            </div>

            {riders.length === 0 ? (
              <p className="sub">
                No riders yet — add who delivers for this store.
              </p>
            ) : (
              riders.map((rider) => (
                <div className="fee-row" key={rider.id}>
                  <div>
                    <strong>{rider.name}</strong>

                    <p className="sub">
                      {rider.vehicle}
                      {rider.phone ? ` · ${rider.phone}` : ''}
                      {rider.notes ? ` · ${rider.notes}` : ''}
                    </p>
                  </div>

                  <div className="btn-row">
                    <span className={rider.active ? 'tag on' : 'tag off'}>
                      {rider.active ? 'Active' : 'Off'}
                    </span>

                    <button
                      className="btn-soft"
                      type="button"
                      onClick={() => {
                        void apiFetch(`/admin/riders/${rider.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({
                            active: !rider.active,
                          }),
                        })
                          .then(refreshRiders)
                          .then(() =>
                            notify(
                              rider.active
                                ? 'Rider set off-duty'
                                : 'Rider set active',
                            ),
                          )
                          .catch((error: unknown) =>
                            notify(
                              error instanceof Error
                                ? error.message
                                : 'Could not update rider',
                            ),
                          )
                      }}
                    >
                      {rider.active ? 'Set off' : 'Activate'}
                    </button>

                    <button
                      className="btn-soft"
                      type="button"
                      onClick={() => {
                        if (!confirm(`Remove ${rider.name}?`)) return

                        void apiFetch(`/admin/riders/${rider.id}`, {
                          method: 'DELETE',
                        })
                          .then(refreshRiders)
                          .then(() => notify('Rider removed'))
                          .catch((error: unknown) =>
                            notify(
                              error instanceof Error
                                ? error.message
                                : 'Could not remove rider',
                            ),
                          )
                      }}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))
            )}
          </article>

          <article className="card">
            <h2>Add rider</h2>

            <label className="field">
              Name
              <input
                value={riderForm.name}
                onChange={(event) =>
                  setRiderForm({
                    ...riderForm,
                    name: event.target.value,
                  })
                }
                placeholder="Alex Rivera"
              />
            </label>

            <label className="field">
              Phone
              <input
                value={riderForm.phone}
                onChange={(event) =>
                  setRiderForm({
                    ...riderForm,
                    phone: event.target.value,
                  })
                }
                placeholder="+92 300 1234567"
              />
            </label>

            <label className="field">
              Vehicle
              <select
                value={riderForm.vehicle}
                onChange={(event) =>
                  setRiderForm({
                    ...riderForm,
                    vehicle: event.target.value,
                  })
                }
              >
                <option value="Bike">Bike</option>
                <option value="Scooter">Scooter</option>
                <option value="Car">Car</option>
                <option value="Walk">Walk</option>
              </select>
            </label>

            <label className="field">
              Notes
              <input
                value={riderForm.notes}
                onChange={(event) =>
                  setRiderForm({
                    ...riderForm,
                    notes: event.target.value,
                  })
                }
                placeholder="Evening shift, express only…"
              />
            </label>

            <div className="modal-actions">
              <button
                className="btn-dark"
                type="button"
                onClick={() => {
                  if (!riderForm.name.trim()) {
                    notify('Enter rider name')
                    return
                  }

                  void apiFetch('/admin/riders', {
                    method: 'POST',
                    body: JSON.stringify({
                      storeId: deskStoreId,
                      name: riderForm.name.trim(),
                      phone: riderForm.phone.trim(),
                      vehicle: riderForm.vehicle,
                      notes: riderForm.notes.trim(),
                    }),
                  })
                    .then(async () => {
                      setRiderForm({
                        name: '',
                        phone: '',
                        vehicle: 'Bike',
                        notes: '',
                      })

                      await refreshRiders()
                      notify('Rider added')
                    })
                    .catch((error: unknown) =>
                      notify(
                        error instanceof Error
                          ? error.message
                          : 'Could not add rider',
                      ),
                    )
                }}
              >
                Add rider
              </button>
            </div>
          </article>
        </section>

        <section className="split-2 mt">
          <article className="card">
            <div className="block-head">
              <h2>Store snapshot</h2>

              <div className="btn-row">
                <button
                  className="btn-soft"
                  type="button"
                  onClick={() => openEditStore(activeStore)}
                >
                  <Pencil size={14} /> Edit store
                </button>
                <span className={activeStore.isOpen ? 'tag on' : 'tag off'}>
                  {activeStore.isOpen ? 'Open' : 'Closed'}
                </span>
              </div>
            </div>

            <p className="sub">
              <MapPin size={13} /> {activeStore.address}
            </p>

            <div className="profile-stat">
              <span>Store code</span>
              <b>{activeStore.code ?? '—'}</b>
            </div>

            <div className="profile-stat">
              <span>Pharmacist</span>
              <b>{activeStore.pharmacist || '—'}</b>
            </div>

            <div className="profile-stat">
              <span>Phone</span>
              <b>{activeStore.phone || '—'}</b>
            </div>

            <div className="profile-stat">
              <span>Orders today</span>
              <b>{activeStore.ordersToday}</b>
            </div>

            <div className="profile-stat">
              <span>Delivery coverage</span>
              <b>
                {activeStore.city || 'City not set'} ·{' '}
                {(activeStore.deliveryCities ?? []).length
                  ? (activeStore.deliveryCities ?? []).join(', ')
                  : 'no multi-city list'}{' '}
                · local max {activeStore.maxDeliveryDistanceKm ?? 30} km
              </b>
            </div>

            <div className="split-2 mt">
              <label className="field">
                Store city (Pakistan)
                <input
                  value={areaForm.city}
                  onChange={(event) =>
                    setAreaForm({ ...areaForm, city: event.target.value })
                  }
                  placeholder="Karachi"
                />
              </label>

              <label className="field">
                Country
                <input
                  value={areaForm.country}
                  onChange={(event) =>
                    setAreaForm({ ...areaForm, country: event.target.value })
                  }
                  placeholder="Pakistan"
                />
              </label>
            </div>

            <div className="split-2">
              <label className="field">
                Map latitude (Pakistan only)
                <input
                  inputMode="decimal"
                  value={areaForm.mapLat}
                  onChange={(event) =>
                    setAreaForm({ ...areaForm, mapLat: event.target.value })
                  }
                  placeholder="24.8607"
                />
              </label>
              <label className="field">
                Map longitude (Pakistan only)
                <input
                  inputMode="decimal"
                  value={areaForm.mapLng}
                  onChange={(event) =>
                    setAreaForm({ ...areaForm, mapLng: event.target.value })
                  }
                  placeholder="67.0011"
                />
              </label>
            </div>

            <label className="field">
              Delivery cities / areas (comma-separated). Only listed places are
              deliverable for multi-city coverage. Example: Karachi, Lahore,
              Islamabad. Use &quot;nationwide pakistan&quot; only when the business
              confirms full coverage.
              <input
                value={areaForm.deliveryCities}
                onChange={(event) =>
                  setAreaForm({ ...areaForm, deliveryCities: event.target.value })
                }
                placeholder="Karachi, Lahore"
              />
            </label>

            <label className="field">
              Local max delivery distance (km) — used when the customer is not
              matched by the city list above
              <input
                inputMode="decimal"
                value={areaForm.maxDeliveryDistanceKm}
                onChange={(event) =>
                  setAreaForm({
                    ...areaForm,
                    maxDeliveryDistanceKm: event.target.value,
                  })
                }
                placeholder="30"
              />
            </label>

            {optionForms.length ? (
              <div className="mt" style={{ display: 'grid', gap: 12 }}>
                <p className="muted">
                  Delivery options — set fee, ETA, availability, and zone text
                  (comma-separated cities/areas). Leave zone empty to rely on
                  store delivery cities / local radius above. Do not mark
                  nationwide unless the business confirms it.
                </p>
                {optionForms.map((option, index) => (
                  <div key={option.id} className="split-2" style={{ alignItems: 'end' }}>
                    <label className="field">
                      {option.type} label
                      <input
                        value={option.label}
                        onChange={(event) => {
                          const next = [...optionForms]
                          next[index] = { ...option, label: event.target.value }
                          setOptionForms(next)
                        }}
                      />
                    </label>
                    <label className="field">
                      Fee
                      <input
                        inputMode="decimal"
                        value={option.fee}
                        onChange={(event) => {
                          const next = [...optionForms]
                          next[index] = { ...option, fee: event.target.value }
                          setOptionForms(next)
                        }}
                      />
                    </label>
                    <label className="field">
                      ETA (minutes)
                      <input
                        inputMode="numeric"
                        value={option.etaMinutes}
                        onChange={(event) => {
                          const next = [...optionForms]
                          next[index] = {
                            ...option,
                            etaMinutes: event.target.value,
                          }
                          setOptionForms(next)
                        }}
                      />
                    </label>
                    <label className="field">
                      Zone cities/areas
                      <input
                        value={option.deliveryArea}
                        onChange={(event) => {
                          const next = [...optionForms]
                          next[index] = {
                            ...option,
                            deliveryArea: event.target.value,
                          }
                          setOptionForms(next)
                        }}
                        placeholder="Karachi, Lahore"
                      />
                    </label>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={option.available}
                        onChange={(event) => {
                          const next = [...optionForms]
                          next[index] = {
                            ...option,
                            available: event.target.checked,
                          }
                          setOptionForms(next)
                        }}
                      />
                      Available
                    </label>
                  </div>
                ))}
              </div>
            ) : (
              <p className="sub">
                No delivery options yet. Publish/create flow adds Standard, Express, and Pickup.
                You can still save Pakistan city coverage above; option fees appear after options exist.
              </p>
            )}

            <div className="modal-actions">
              <button
                className="btn-dark"
                type="button"
                onClick={() => {
                  const maxKm = Number(areaForm.maxDeliveryDistanceKm)
                  const lat = areaForm.mapLat.trim()
                    ? Number(areaForm.mapLat)
                    : null
                  const lng = areaForm.mapLng.trim()
                    ? Number(areaForm.mapLng)
                    : null
                  if (!areaForm.city.trim()) {
                    notify('Enter the store city in Pakistan')
                    return
                  }
                  if (!areaForm.country.trim()) {
                    notify('Enter country (Pakistan)')
                    return
                  }
                  if (
                    areaForm.country.trim().toLowerCase() !== 'pakistan' &&
                    areaForm.country.trim().toLowerCase() !== 'pk'
                  ) {
                    notify('Country must be Pakistan')
                    return
                  }
                  if (!Number.isFinite(maxKm) || maxKm <= 0) {
                    notify('Max delivery distance must be greater than 0')
                    return
                  }
                  if (
                    (lat != null || lng != null) &&
                    (!Number.isFinite(lat) ||
                      !Number.isFinite(lng) ||
                      lat! < 23.6 ||
                      lat! > 37.2 ||
                      lng! < 60.85 ||
                      lng! > 77.15)
                  ) {
                    notify(
                      'Map pin must be inside Pakistan (lat 23.6–37.2, lng 60.85–77.15)',
                    )
                    return
                  }
                  const deliveryOptions: {
                    id: string
                    label: string
                    available: boolean
                    fee: number
                    etaMinutes: number
                    deliveryArea: string
                  }[] = []
                  for (const option of optionForms) {
                    const fee = Number(option.fee)
                    const etaMinutes = Number(option.etaMinutes)
                    if (!Number.isFinite(fee) || fee < 0) {
                      notify(`Invalid fee for ${option.type}`)
                      return
                    }
                    if (!Number.isFinite(etaMinutes) || etaMinutes < 1) {
                      notify(`Invalid ETA for ${option.type}`)
                      return
                    }
                    deliveryOptions.push({
                      id: option.id,
                      label: option.label.trim() || option.type,
                      available: option.available,
                      fee,
                      etaMinutes: Math.round(etaMinutes),
                      deliveryArea: option.deliveryArea.trim(),
                    })
                  }
                  const deliveryCities = areaForm.deliveryCities
                    .split(/[,;/|]+/)
                    .map((part) => part.trim())
                    .filter(Boolean)
                  void updatePharmacy(activeStore.id, {
                    city: areaForm.city.trim(),
                    country: areaForm.country.trim(),
                    maxDeliveryDistanceKm: maxKm,
                    deliveryCities,
                    mapLat: lat,
                    mapLng: lng,
                    deliveryOptions,
                  } as never)
                    .then(() =>
                      notify(
                        lat == null || lng == null
                          ? 'Saved in Admin. Customer app will hide this store until a verified Pakistan map pin is set.'
                          : 'Pakistan location & delivery coverage saved',
                      ),
                    )
                    .catch((error: unknown) =>
                      notify(
                        error instanceof Error
                          ? error.message
                          : 'Could not save delivery area',
                      ),
                    )
                }}
              >
                Save location &amp; delivery coverage
              </button>
            </div>

            <div className="mt">
              <div className="block-head">
                <h2>Store working hours</h2>
                <span className="count-pill">Pakistan time</span>
              </div>
              <p className="sub">
                Timezone: Asia/Karachi. Opening time is included; closing time is excluded.
                Leave a day blank for no weekly time restriction.
              </p>

              {scheduleDays.map((day) => {
                const hours = weeklyHours[day.key] ?? null
                return (
                  <div className="profile-stat" key={day.key}>
                    <strong>{day.label}</strong>
                    <label className="field">
                      <input
                        type="checkbox"
                        checked={closedDays.includes(day.key)}
                        onChange={(event) =>
                          setClosedDays((current) =>
                            event.target.checked
                              ? [...current, day.key]
                              : current.filter((item) => item !== day.key),
                          )
                        }
                      />
                      Closed
                    </label>
                    <div className="split-2">
                      <label className="field">
                        Opens
                        <input
                          type="time"
                          value={hours?.open ?? ''}
                          onChange={(event) =>
                            setWeeklyHours((current) => ({
                              ...current,
                              [day.key]: {
                                open: event.target.value,
                                close: current[day.key]?.close ?? '',
                              },
                            }))
                          }
                        />
                      </label>
                      <label className="field">
                        Closes
                        <input
                          type="time"
                          value={hours?.close ?? ''}
                          onChange={(event) =>
                            setWeeklyHours((current) => ({
                              ...current,
                              [day.key]: {
                                open: current[day.key]?.open ?? '',
                                close: event.target.value,
                              },
                            }))
                          }
                        />
                      </label>
                    </div>
                  </div>
                )
              })}

              <div className="mt" style={{ paddingTop: 12, borderTop: '1px solid var(--line)' }}>
                <div className="block-head" style={{ marginBottom: 8 }}>
                  <strong>Holiday Calendar</strong>
                  <button
                    type="button"
                    className="btn-soft"
                    onClick={() => setShowRawHolidayJson((v) => !v)}
                  >
                    {showRawHolidayJson ? 'Hide raw JSON' : 'Edit raw JSON'}
                  </button>
                </div>

                {(() => {
                  let parsedHolidays: Array<{ date: string; closed?: boolean; open?: string; close?: string }> = []
                  try {
                    const raw = JSON.parse(holidayHoursText)
                    if (Array.isArray(raw)) parsedHolidays = raw
                  } catch {
                    parsedHolidays = []
                  }
                  const syncHolidays = (next: typeof parsedHolidays) => {
                    setHolidayHoursText(JSON.stringify(next, null, 2))
                  }
                  return (
                    <>
                      <div className="inline-actions" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
                        <label className="field" style={{ minWidth: 145 }}>
                          Holiday date
                          <input type="date" value={holidayDate} onChange={(e) => setHolidayDate(e.target.value)} />
                        </label>
                        <label className="field" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 8 }}>
                          <input type="checkbox" checked={holidayClosed} onChange={(e) => setHolidayClosed(e.target.checked)} />
                          Closed all day
                        </label>
                        {!holidayClosed ? (
                          <>
                            <label className="field" style={{ width: 110 }}>
                              Open
                              <input type="time" value={holidayOpen} onChange={(e) => setHolidayOpen(e.target.value)} />
                            </label>
                            <label className="field" style={{ width: 110 }}>
                              Close
                              <input type="time" value={holidayClose} onChange={(e) => setHolidayClose(e.target.value)} />
                            </label>
                          </>
                        ) : null}
                        <button
                          type="button"
                          className="btn-soft"
                          onClick={() => {
                            if (!holidayDate) return notify('Choose a holiday date first')
                            const entry = holidayClosed
                              ? { date: holidayDate, closed: true }
                              : { date: holidayDate, open: holidayOpen || '10:00', close: holidayClose || '16:00' }
                            const filtered = parsedHolidays.filter((h) => h.date !== holidayDate)
                            syncHolidays([...filtered, entry].sort((a, b) => a.date.localeCompare(b.date)))
                            setHolidayDate('')
                          }}
                        >
                          Add holiday
                        </button>
                      </div>

                      {parsedHolidays.length > 0 ? (
                        <div className="mt" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {parsedHolidays.map((h) => (
                            <div key={h.date} className="profile-stat">
                              <span>
                                <strong>{h.date}</strong> · {h.closed ? 'Closed all day' : `Special hours ${h.open ?? '—'}–${h.close ?? '—'}`}
                              </span>
                              <button
                                type="button"
                                className="btn-soft"
                                onClick={() => syncHolidays(parsedHolidays.filter((x) => x.date !== h.date))}
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="sub mt">No holiday overrides added yet.</p>
                      )}

                      {showRawHolidayJson ? (
                        <label className="field mt">
                          Holiday hours (JSON)
                          <textarea
                            rows={4}
                            value={holidayHoursText}
                            onChange={(event) => setHolidayHoursText(event.target.value)}
                            placeholder={'[{"date":"2026-12-25","closed":true}]'}
                          />
                        </label>
                      ) : null}
                    </>
                  )
                })()}
              </div>

              <div className="modal-actions">
                <button
                  className="btn-dark"
                  type="button"
                  onClick={() => {
                    const nextWeekly: Record<string, { open: string; close: string }> = {}
                    const validTime = (value: string) =>
                      /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)

                    for (const day of scheduleDays) {
                      const open = weeklyHours[day.key]?.open?.trim() ?? ''
                      const close = weeklyHours[day.key]?.close?.trim() ?? ''
                      if (!open && !close) continue
                      if (!validTime(open) || !validTime(close)) {
                        notify(`Enter valid opening and closing times for ${day.label}`)
                        return
                      }
                      if (close <= open) {
                        notify(`Closing time must be after opening time on ${day.label}`)
                        return
                      }
                      nextWeekly[day.key] = { open, close }
                    }

                    let nextHolidayHours: unknown[]
                    try {
                      const parsed: unknown = JSON.parse(holidayHoursText)
                      if (!Array.isArray(parsed)) {
                        notify('Holiday hours must be a JSON array')
                        return
                      }
                      nextHolidayHours = parsed
                    } catch {
                      notify('Holiday hours JSON is invalid')
                      return
                    }

                    const todayKey = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][
                      new Date().getDay()
                    ]
                    const openUntilSource =
                      nextWeekly[todayKey]?.close ||
                      scheduleDays.map((day) => nextWeekly[day.key]?.close).find(Boolean) ||
                      ''
                    void updatePharmacy(activeStore.id, {
                      weeklyHours: nextWeekly,
                      closedDays,
                      holidayHours: nextHolidayHours,
                      ...(openUntilSource
                        ? { openUntil: formatCloseAsOpenUntil(openUntilSource) }
                        : {}),
                    })
                  }}
                >
                  Save schedule
                </button>
              </div>
            </div>
            <div className="profile-stat">
              <span>Revenue today</span>
              <b>{money(activeStore.revenueToday, 0)}</b>
            </div>

            <div className="control-row mt">
              <span className="control-ico">
                <Phone size={16} />
              </span>

              <div>
                <strong>Store open flag</strong>

                <p>
                  {activeStore.isOpen
                    ? 'Marked open for the store desk and eligibility checks.'
                    : 'Marked closed — not shoppable until reopened.'}
                </p>
              </div>

              <Toggle
                on={activeStore.isOpen}
                label={`Open flag at ${activeStore.name}`}
                onClick={() =>
                  void setPharmacyOpen(
                    deskStoreId,
                    !activeStore.isOpen,
                  )
                }
              />
            </div>

            <div className="control-row mt">
              <span className="control-ico">
                <Phone size={16} />
              </span>

              <div>
                <strong>Accepting app orders</strong>

                <p>
                  {activeStore.acceptingOrders
                    ? 'Customers can place orders when the store is also eligible by hours/status.'
                    : 'Order intake paused even if the store is marked open.'}
                </p>
              </div>

              <Toggle
                on={Boolean(activeStore.acceptingOrders)}
                label={`Accepting orders at ${activeStore.name}`}
                onClick={() =>
                  void updatePharmacy(deskStoreId, {
                    acceptingOrders: !activeStore.acceptingOrders,
                    ...(activeStore.acceptingOrders ? {} : { isOpen: true }),
                  })
                }
              />
            </div>
          </article>

          <article className="card">
            <div className="block-head">
              <h2>Current delivery charges</h2>

              <span className="count-pill">
                {rules.length ? `${rules.length} set` : 'None'}
              </span>
            </div>

            {rules.length === 0 ? (
              <p className="sub">
                No delivery or service fee set yet.
              </p>
            ) : (
              rules.map((item) => {
                const summary = feeSummary(item)

                return (
                  <div className="fee-row" key={item.id}>
                    <div>
                      <strong>{summary.label}</strong>

                      <p className="sub">
                        {summary.kind}
                        {summary.delivery}
                      </p>
                    </div>

                    <div className="btn-row">
                      <b
                        className={
                          item.mode === 'PERCENT'
                            ? 'fee-percent'
                            : ''
                        }
                      >
                        {summary.amount}
                      </b>

                      <button
                        className="btn-soft"
                        type="button"
                        onClick={() => {
                          setEditingRuleId(item.id)
                          setRule({
                            kind: item.kind,
                            label: item.label,
                            mode: item.mode,
                            amount: String(item.amount),
                            percentBase: item.percentBase ?? 'PRODUCT_SUBTOTAL',
                            deliveryType: item.deliveryType ?? '',
                            minDistanceKm:
                              item.minDistanceKm != null ? String(item.minDistanceKm) : '',
                            maxDistanceKm:
                              item.maxDistanceKm != null ? String(item.maxDistanceKm) : '',
                            perKmRate:
                              item.perKmRate != null ? String(item.perKmRate) : '0',
                          })
                        }}
                      >
                        Edit
                      </button>

                      <button
                        className="btn-soft"
                        type="button"
                        onClick={() => {
                          void apiFetch(
                            `/admin/charge-rules/${item.id}`,
                            { method: 'DELETE' },
                          )
                            .then(refresh)
                            .then(() => notify('Charge removed'))
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                )
              })
            )}

            {services.map((service) => (
              <div className="profile-stat" key={service.id}>
                <span>{service.name}</span>

                <button
                  className="btn-soft"
                  type="button"
                  onClick={() => {
                    void apiFetch(
                      `/admin/services/${service.id}`,
                      { method: 'DELETE' },
                    )
                      .then(refresh)
                      .then(() => notify('Service removed'))
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
          </article>
        </section>

        <section className="split-2 mt">
          <article className="card">
            <h2>Add service</h2>

            <label className="field">
              Service name
              <input
                value={serviceName}
                onChange={(event) =>
                  setServiceName(event.target.value)
                }
                placeholder="Consultation"
              />
            </label>

            <div className="modal-actions">
              <button
                className="btn-dark"
                type="button"
                onClick={() => {
                  if (!serviceName.trim()) return

                  void apiFetch('/admin/services', {
                    method: 'POST',
                    body: JSON.stringify({
                      storeId: deskStoreId,
                      name: serviceName.trim(),
                    }),
                  }).then(async () => {
                    setServiceName('')
                    await refresh()
                    notify('Service added')
                  })
                }}
              >
                Add service
              </button>
            </div>
          </article>

          <article className="card">
            <h2>{editingRuleId ? 'Edit delivery / fee' : 'Add delivery / fee'}</h2>

            {rule.kind === 'DELIVERY' ? (
              <div className="btn-row" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
                <button
                  className="btn-soft"
                  type="button"
                  onClick={() =>
                    setRule({
                      ...rule,
                      label: `Nearby ${rule.deliveryType || 'standard'} (0-3 km)`,
                      minDistanceKm: '0',
                      maxDistanceKm: '3',
                      amount: rule.deliveryType === 'express' ? '4.00' : '2.00',
                      perKmRate: '0',
                    })
                  }
                >
                  Nearby (0-3 km)
                </button>
                <button
                  className="btn-soft"
                  type="button"
                  onClick={() =>
                    setRule({
                      ...rule,
                      label: `Mid-range ${rule.deliveryType || 'standard'} (3-8 km)`,
                      minDistanceKm: '3',
                      maxDistanceKm: '8',
                      amount: rule.deliveryType === 'express' ? '7.50' : '4.50',
                      perKmRate: '0',
                    })
                  }
                >
                  Mid-range (3-8 km)
                </button>
                <button
                  className="btn-soft"
                  type="button"
                  onClick={() =>
                    setRule({
                      ...rule,
                      label: `Far ${rule.deliveryType || 'standard'} (8+ km)`,
                      minDistanceKm: '8',
                      maxDistanceKm: '',
                      amount: rule.deliveryType === 'express' ? '11.00' : '7.50',
                      perKmRate: rule.deliveryType === 'express' ? '0.75' : '0.50',
                    })
                  }
                >
                  Far (8+ km)
                </button>
              </div>
            ) : null}

            <label className="field">
              Charge label
              <input
                value={rule.label}
                onChange={(event) =>
                  setRule({
                    ...rule,
                    label: event.target.value,
                  })
                }
                placeholder="Standard delivery"
              />
            </label>

            <label className="field">
              Kind
              <select
                value={rule.kind}
                onChange={(event) =>
                  setRule({
                    ...rule,
                    kind: event.target.value,
                  })
                }
              >
                <option value="DELIVERY">Delivery</option>
                <option value="SERVICE">Service</option>
                <option value="BFP">BFP</option>
              </select>
            </label>

            <label className="field">
              Mode
              <select
                value={rule.mode}
                onChange={(event) =>
                  setRule({
                    ...rule,
                    mode: event.target.value,
                  })
                }
              >
                <option value="FIXED">Fixed amount</option>
                <option value="PERCENT">Percent (%)</option>
              </select>
            </label>

            <label className="field">
              {rule.mode === 'PERCENT'
                ? 'Fee percent (%)'
                : 'Fixed amount'}

              <input
                inputMode="decimal"
                value={rule.amount}
                onChange={(event) =>
                  setRule({
                    ...rule,
                    amount: event.target.value,
                  })
                }
              />
            </label>

            {rule.mode === 'PERCENT' ? (
              <label className="field">
                Percentage of
                <select
                  value={rule.percentBase}
                  onChange={(event) =>
                    setRule({
                      ...rule,
                      percentBase: event.target.value,
                    })
                  }
                >
                  <option value="PRODUCT_SUBTOTAL">
                    Product subtotal
                  </option>
                  <option value="DELIVERY">Delivery</option>
                  <option value="SERVICE">Service</option>
                  <option value="PRODUCT_AND_DELIVERY">
                    Products plus delivery
                  </option>
                  <option value="SUBTOTAL_BEFORE_BFP">
                    Subtotal before BFP
                  </option>
                </select>
              </label>
            ) : null}

            {rule.kind === 'DELIVERY' ? (
              <>
                <label className="field">
                  Delivery type
                  <select
                    value={rule.deliveryType}
                    onChange={(event) =>
                      setRule({
                        ...rule,
                        deliveryType: event.target.value,
                      })
                    }
                  >
                    <option value="standard">Standard</option>
                    <option value="express">Express</option>
                    <option value="pickup">Store pickup</option>
                    <option value="">Any</option>
                  </select>
                </label>

                <div className="split-2">
                  <label className="field">
                    Min distance (km)
                    <input
                      inputMode="decimal"
                      value={rule.minDistanceKm}
                      placeholder="0"
                      onChange={(event) =>
                        setRule({
                          ...rule,
                          minDistanceKm: event.target.value,
                        })
                      }
                    />
                  </label>

                  <label className="field">
                    Max distance (km, blank = unlimited)
                    <input
                      inputMode="decimal"
                      value={rule.maxDistanceKm}
                      placeholder="e.g. 3, 8, or blank"
                      onChange={(event) =>
                        setRule({
                          ...rule,
                          maxDistanceKm: event.target.value,
                        })
                      }
                    />
                  </label>
                </div>

                <label className="field">
                  Extra per km beyond min distance ($)
                  <input
                    inputMode="decimal"
                    value={rule.perKmRate}
                    placeholder="0.50"
                    onChange={(event) =>
                      setRule({
                        ...rule,
                        perKmRate: event.target.value,
                      })
                    }
                  />
                </label>
              </>
            ) : null}

            <div className="modal-actions">
              {editingRuleId ? (
                <button
                  className="btn-soft"
                  type="button"
                  onClick={() => {
                    setEditingRuleId(null)
                    setRule({
                      kind: 'DELIVERY',
                      label: '',
                      mode: 'FIXED',
                      amount: '2.00',
                      percentBase: 'PRODUCT_SUBTOTAL',
                      deliveryType: 'standard',
                      minDistanceKm: '0',
                      maxDistanceKm: '3',
                      perKmRate: '0',
                    })
                  }}
                >
                  Cancel edit
                </button>
              ) : null}

              <button
                className="btn-dark"
                type="button"
                onClick={() => {
                  if (!rule.label.trim()) return

                  const parsedMin =
                    rule.kind === 'DELIVERY' && rule.minDistanceKm.trim() !== ''
                      ? Number(rule.minDistanceKm)
                      : null
                  const parsedMax =
                    rule.kind === 'DELIVERY' && rule.maxDistanceKm.trim() !== ''
                      ? Number(rule.maxDistanceKm)
                      : null
                  const parsedPerKm =
                    rule.kind === 'DELIVERY' && rule.perKmRate.trim() !== ''
                      ? Number(rule.perKmRate)
                      : null

                  const payload = {
                    storeId: deskStoreId,
                    kind: rule.kind,
                    label: rule.label.trim(),
                    mode: rule.mode,
                    amount: Number(rule.amount),
                    percentBase:
                      rule.mode === 'PERCENT'
                        ? rule.percentBase
                        : null,
                    deliveryType:
                      rule.kind === 'DELIVERY' && rule.deliveryType
                        ? rule.deliveryType
                        : null,
                    minDistanceKm: parsedMin,
                    maxDistanceKm: parsedMax,
                    perKmRate: parsedPerKm,
                  }

                  const req = editingRuleId
                    ? apiFetch(`/admin/charge-rules/${editingRuleId}`, {
                        method: 'PATCH',
                        body: JSON.stringify(payload),
                      })
                    : apiFetch('/admin/charge-rules', {
                        method: 'POST',
                        body: JSON.stringify(payload),
                      })

                  void req
                    .then(async () => {
                      setEditingRuleId(null)
                      setRule({
                        ...rule,
                        label: '',
                      })

                      await refresh()
                      notify(
                        editingRuleId
                          ? 'Delivery charge updated'
                          : 'Delivery charge saved',
                      )
                    })
                    .catch((error: unknown) =>
                      notify(
                        error instanceof Error
                          ? error.message
                          : 'Could not save the charge',
                      ),
                    )
                }}
              >
                {editingRuleId ? 'Save changes' : 'Add charge'}
              </button>
            </div>
          </article>
        </section>
        {editStoreModal}
      </>
    )
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Stores</h1>

          <p className="sub">
            Open any store to manage its products, stock, expiry,
            opening time, and delivery — full header and sidebar
            for that store.
          </p>
        </div>

        {isMainAdmin ? (
          <button
            className="btn-dark"
            type="button"
            onClick={() => {
              setCreateForm(emptyCreate())
              setSaveAsDraft(true)
              setCreateOpen(true)
            }}
          >
            Add store
          </button>
        ) : null}
      </div>

      <div className="page-toolbar">
        <input
          value={storeQuery}
          onChange={(event) => setStoreQuery(event.target.value)}
          placeholder="Search name or code"
          aria-label="Search stores"
        />
        <div className="inline-actions">
          {(
            ['all', 'draft', 'active', 'paused', 'archived'] as const
          ).map((filter) => (
            <button
              key={filter}
              className={
                statusFilter === filter ? 'chip is-on' : 'chip'
              }
              type="button"
              onClick={() => setStatusFilter(filter)}
            >
              {filter === 'all' ? 'All' : storeStatusLabel(filter)}
            </button>
          ))}
        </div>
      </div>

      {/* Stores Table */}
      <section className="card table-wrap table-static pharmacy-table">
        <table>
          <thead>
            <tr>
              <th>STORE</th>
              <th>LOCATION</th>
              <th>PHARMACIST</th>
              <th>PRODUCTS</th>
              <th>ORDERS TODAY</th>
              <th>REVENUE</th>
              <th>STATUS</th>
              <th>ACTIONS</th>
            </tr>
          </thead>

          <tbody>
            {listedStores.map((item) => {
              const storeStatus = item.status ?? 'active'
              const fees = item.fees ?? []

              const productCount = snapshot!.medicines.filter(
                (med) => med.storeId === item.id,
              ).length

              const lowStock = snapshot!.medicines.filter(
                (med) =>
                  med.storeId === item.id &&
                  med.lowStockAlerts &&
                  med.stock <= snapshot!.settings.lowStockThreshold,
              ).length

              return (
                <tr key={item.id}>
                  <td>
                    <strong>{item.name}</strong>

                    <p className="sub">
                      {item.code ?? '—'}
                    </p>

                    <span className="stars">
                      <Star size={14} /> {item.rating.toFixed(1)}
                    </span>
                  </td>

                  <td>
                    <MapPin size={13} /> {item.address}

                    <p className="sub">
                      Open until: {item.openUntil}
                    </p>
                  </td>

                  <td>
                    {item.pharmacist}

                    <p className="sub">
                      <Phone size={13} /> {item.phone}
                    </p>
                  </td>

                  <td>
                    <strong>{productCount}</strong>

                    {lowStock > 0 ? (
                      <p className="sub">
                        {lowStock} low stock
                      </p>
                    ) : null}
                  </td>

                  <td>{item.ordersToday}</td>

                  <td>{money(item.revenueToday, 0)}</td>

                  <td>
                    <span
                      className={
                        storeStatus === 'active'
                          ? 'tag on'
                          : 'tag off'
                      }
                    >
                      {storeStatusLabel(storeStatus)}
                    </span>

                    <p className="sub">
                      {storeStatus === 'archived'
                        ? 'Orders disabled'
                        : item.isOpen
                          ? item.acceptingOrders === false
                            ? 'Open · orders paused'
                            : 'Open · accepting orders'
                          : 'Closed'}
                    </p>

                    {storeStatus === 'archived' ? (
                      <span className="tag off">
                        Archived — toggle disabled
                      </span>
                    ) : (
                      <Toggle
                        on={item.isOpen}
                        label={`Accepting orders at ${item.name}`}
                        onClick={() =>
                          void setPharmacyOpen(
                            item.id,
                            !item.isOpen,
                          )
                        }
                      />
                    )}
                  </td>

                  <td>
                    <div className="btn-row">
                      <button
                        className="btn-dark"
                        type="button"
                        onClick={() =>
                          openStore(item.id, 'overview')
                        }
                      >
                        Open
                      </button>

                      <button
                        className="btn-soft"
                        type="button"
                        onClick={() => openEditStore(item)}
                      >
                        <Pencil size={14} /> Edit
                      </button>

                      {isMainAdmin ? (
                        <>
                          {storeStatus === 'draft' ? (
                            <button
                              className="btn-soft"
                              type="button"
                              onClick={() =>
                                void setStoreStatus(
                                  item.id,
                                  'active',
                                  true,
                                )
                              }
                            >
                              Publish
                            </button>
                          ) : null}

                          {storeStatus === 'active' ? (
                            <button
                              className="btn-soft"
                              type="button"
                              onClick={() =>
                                void setStoreStatus(
                                  item.id,
                                  'paused',
                                  false,
                                )
                              }
                            >
                              Pause
                            </button>
                          ) : null}

                          {storeStatus === 'paused' ? (
                            <button
                              className="btn-soft"
                              type="button"
                              onClick={() =>
                                void setStoreStatus(
                                  item.id,
                                  'active',
                                  true,
                                )
                              }
                            >
                              Resume
                            </button>
                          ) : null}

                          {storeStatus === 'archived' ? (
                            <button
                              className="btn-dark"
                              type="button"
                              onClick={() => {
                                if (
                                  !confirm(
                                    `Unarchive ${item.name} and reopen it for orders?`,
                                  )
                                ) {
                                  return
                                }

                                void setStoreStatus(
                                  item.id,
                                  'active',
                                  true,
                                )
                              }}
                            >
                              Unarchive
                            </button>
                          ) : (
                            <button
                              className="btn-soft"
                              type="button"
                              onClick={() => {
                                if (
                                  !confirm(
                                    `Are you sure you want to archive ${item.name}?`,
                                  )
                                ) {
                                  return
                                }

                                void setStoreStatus(
                                  item.id,
                                  'archived',
                                  false,
                                )
                              }}
                            >
                              Archive
                            </button>
                          )}

                          <button
                            className="btn-soft"
                            type="button"
                            onClick={() => {
                              if (
                                !confirm(
                                  `Delete or close ${item.name}? Stores with orders are closed instead of deleted.`,
                                )
                              ) {
                                return
                              }

                              void deletePharmacy(item.id)
                            }}
                          >
                            Delete
                          </button>
                        </>
                      ) : null}
                    </div>

                    {fees.length > 0 ? (
                      <details>
                        <summary>
                          Delivery & fees ({fees.length})
                        </summary>

                        {fees.map((fee) => {
                          const summary = feeSummary(fee)

                          return (
                            <div
                              className="fee-row"
                              key={fee.id}
                            >
                              <strong>{summary.label}</strong>
                              <span>{summary.amount}</span>
                            </div>
                          )
                        })}
                      </details>
                    ) : null}
                  </td>
                </tr>
              )
            })}

            {listedStores.length === 0 ? (
              <tr>
                <td colSpan={8}>No stores found.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>

      <Modal
        open={createOpen}
        title="Add store"
        subtitle="New stores start as draft until you publish. Delivery fees are created automatically when you publish."
        onClose={() => setCreateOpen(false)}
      >
        <label className="field">
          Store name
          <input
            value={createForm.name}
            onChange={(event) =>
              setCreateForm({
                ...createForm,
                name: event.target.value,
              })
            }
            placeholder="Ali Pharmacy"
          />
        </label>

        <label className="field">
          Store code
          <input
            value={createForm.code}
            onChange={(event) =>
              setCreateForm({
                ...createForm,
                code: event.target.value,
              })
            }
            placeholder="ALI"
          />
        </label>

        {createCodeTaken ? (
          <p
            className="sub"
            style={{ color: 'var(--danger, #c2410c)' }}
          >
            That code is already used — pick another.
          </p>
        ) : null}

        {createPhoneIssue ? (
          <p
            className="sub"
            style={{ color: 'var(--danger, #c2410c)' }}
          >
            {createPhoneIssue}
          </p>
        ) : null}

        <label className="check">
          <input
            type="checkbox"
            checked={saveAsDraft}
            onChange={(event) =>
              setSaveAsDraft(event.target.checked)
            }
          />
          Save as draft (recommended until hours and catalog are ready)
        </label>

        <label className="field">
          Address
          <input
            value={createForm.address}
            onChange={(event) =>
              setCreateForm({
                ...createForm,
                address: event.target.value,
              })
            }
            placeholder="Verified Pakistan street address"
          />
        </label>

        <div className="split-2">
          <label className="field">
            City (Pakistan)
            <input
              value={createForm.city}
              onChange={(event) =>
                setCreateForm({
                  ...createForm,
                  city: event.target.value,
                })
              }
              placeholder="Karachi"
            />
          </label>
          <label className="field">
            Country
            <input
              value={createForm.country}
              onChange={(event) =>
                setCreateForm({
                  ...createForm,
                  country: event.target.value,
                })
              }
              placeholder="Pakistan"
            />
          </label>
        </div>

        <label className="field">
          Delivery cities (comma-separated, optional)
          <input
            value={createForm.deliveryCities}
            onChange={(event) =>
              setCreateForm({
                ...createForm,
                deliveryCities: event.target.value,
              })
            }
            placeholder="Karachi, Lahore"
          />
        </label>

        <div className="split-2">
          <label className="field">
            Map latitude (Pakistan only, optional)
            <input
              value={createForm.mapLat}
              onChange={(event) =>
                setCreateForm({
                  ...createForm,
                  mapLat: event.target.value,
                })
              }
              placeholder="Leave empty until verified"
              inputMode="decimal"
            />
          </label>
          <label className="field">
            Map longitude (Pakistan only, optional)
            <input
              value={createForm.mapLng}
              onChange={(event) =>
                setCreateForm({
                  ...createForm,
                  mapLng: event.target.value,
                })
              }
              placeholder="Leave empty until verified"
              inputMode="decimal"
            />
          </label>
        </div>
        {createForm.mapLat.trim() && createForm.mapLng.trim() ? (
          <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
            <a
              className="button ghost"
              href={googleMapsSearchUrl({
                lat: Number(createForm.mapLat),
                lng: Number(createForm.mapLng),
              })}
              target="_blank"
              rel="noreferrer"
            >
              Open in Google Maps (Pakistan)
            </a>
            <iframe
              title="Pakistan Google Maps preview"
              src={googleMapsEmbedUrl({
                lat: Number(createForm.mapLat),
                lng: Number(createForm.mapLng),
              })}
              style={{ width: '100%', height: 220, border: 0, borderRadius: 12 }}
            />
          </div>
        ) : (
          <a
            className="button ghost"
            href={googleMapsSearchUrl({
              address: [createForm.address, createForm.city, 'Pakistan']
                .filter(Boolean)
                .join(', '),
            })}
            target="_blank"
            rel="noreferrer"
            style={{ marginBottom: 12 }}
          >
            Search address on Google Maps (Pakistan)
          </a>
        )}
        <p className="sub">
          Without a verified Pakistan map pin, the store saves in Admin but stays hidden from the Customer app.
        </p>

        <label className="field">
          Open until
          <input
            value={createForm.openUntil}
            onChange={(event) =>
              setCreateForm({
                ...createForm,
                openUntil: event.target.value,
              })
            }
            placeholder="9:00 PM"
          />
        </label>

        <label className="field">
          Phone
          <input
            value={createForm.phone}
            onChange={(event) =>
              setCreateForm({
                ...createForm,
                phone: event.target.value,
              })
            }
          />
        </label>

        <label className="field">
          Pharmacist
          <input
            value={createForm.pharmacist}
            onChange={(event) =>
              setCreateForm({
                ...createForm,
                pharmacist: event.target.value,
              })
            }
          />
        </label>

        <label className="field">
          Standard delivery ($)
          <input
            value={createForm.standardDelivery}
            onChange={(event) =>
              setCreateForm({
                ...createForm,
                standardDelivery: event.target.value,
              })
            }
          />
        </label>

        <label className="field">
          Express delivery ($)
          <input
            value={createForm.expressDelivery}
            onChange={(event) =>
              setCreateForm({
                ...createForm,
                expressDelivery: event.target.value,
              })
            }
          />
        </label>

        <div className="modal-actions">
          <button
            className="btn-soft"
            type="button"
            onClick={() => setCreateOpen(false)}
          >
            Cancel
          </button>

          <button
            className="btn-dark"
            type="button"
            onClick={(event) => {
              if (
                !createForm.name.trim() ||
                !createForm.code.trim() ||
                !createForm.address.trim()
              ) {
                notify('Enter store name, code, and address')
                return
              }

              if (createCodeTaken) {
                notify('Store code must be unique')
                return
              }

              if (createPhoneIssue) {
                notify(createPhoneIssue)
                return
              }

              const country = createForm.country.trim() || 'Pakistan'
              if (
                country.toLowerCase() !== 'pakistan' &&
                country.toLowerCase() !== 'pk'
              ) {
                notify('Country must be Pakistan')
                return
              }

              const deliveryCities = createForm.deliveryCities
                .split(/[,;/|]+/)
                .map((part) => part.trim())
                .filter(Boolean)

              const latRaw = createForm.mapLat.trim()
              const lngRaw = createForm.mapLng.trim()
              if ((latRaw && !lngRaw) || (!latRaw && lngRaw)) {
                notify('Enter both map latitude and longitude, or leave both empty')
                return
              }
              let mapLat: number | undefined
              let mapLng: number | undefined
              if (latRaw || lngRaw) {
                mapLat = Number(latRaw)
                mapLng = Number(lngRaw)
                if (!isPakistanMapPair(mapLat, mapLng)) {
                  notify(
                    'Map pin must be inside Pakistan (lat 23.6–37.2, lng 60.85–77.15), or left empty',
                  )
                  return
                }
              }

              const button = event.currentTarget
              button.disabled = true

              void createPharmacy({
                code: normalizeCode(createForm.code),
                name: createForm.name.trim(),
                address: createForm.address.trim(),
                city: createForm.city.trim() || undefined,
                country,
                deliveryCities: deliveryCities.length ? deliveryCities : undefined,
                openUntil:
                  createForm.openUntil.trim() || '9:00 PM',
                phone: createForm.phone.trim(),
                pharmacist: createForm.pharmacist.trim(),
                mapLat,
                mapLng,
                standardDelivery:
                  Number(createForm.standardDelivery) || 0,
                expressDelivery:
                  Number(createForm.expressDelivery) || 0,
                status: saveAsDraft ? 'draft' : 'active',
              })
                .then((id) => {
                  if (!id) return
                  if (mapLat == null || mapLng == null) {
                    notify(
                      'Store created. Customer app will hide it until a verified Pakistan map pin is set.',
                    )
                  }

                  setCreateOpen(false)
                  setCreateForm(emptyCreate())
                  openStore(id, 'overview')
                })
                .finally(() => {
                  button.disabled = false
                })
            }}
          >
            {saveAsDraft ? 'Save draft & open' : 'Create & open'}
          </button>
        </div>
      </Modal>

      {editStoreModal}
    </>
  )
}
