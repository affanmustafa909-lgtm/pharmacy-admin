import { useMemo, useState } from 'react'
import { LocateFixed, MapPin, Navigation, RefreshCw, ZoomIn, ZoomOut } from 'lucide-react'
import { formatWhen } from '../lib/format'
import type { AdminRider } from '../services/ridersApi'
import type { PharmacyLocation } from '../types'

type MapFilter = 'all' | 'with_gps' | 'available' | 'delivering' | 'unavailable'

interface RiderTrackingMapProps {
  riders: AdminRider[]
  stores: PharmacyLocation[]
  onSelectRider: (riderId: string) => void
  onRefresh?: () => void
  refreshing?: boolean
}

function gpsFreshness(recordedAt?: string | null, lat?: number | null, lng?: number | null) {
  if (lat == null || lng == null || !recordedAt) return { label: 'Unavailable', tone: 'off' as const }
  const age = Date.now() - new Date(recordedAt).getTime()
  if (!Number.isFinite(age) || age < 0) return { label: 'Unavailable', tone: 'off' as const }
  if (age > 2 * 60 * 1000) return { label: `Stale (${Math.round(age / 60000)}m)`, tone: 'warn' as const }
  return { label: 'Fresh', tone: 'on' as const }
}

export function RiderTrackingMap({
  riders,
  stores,
  onSelectRider,
  onRefresh,
  refreshing,
}: RiderTrackingMapProps) {
  const [filter, setFilter] = useState<MapFilter>('all')
  const [zoom, setZoom] = useState(1)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const storesWithCoords = useMemo(
    () => stores.filter((s) => s.mapLat != null && s.mapLng != null && Number.isFinite(s.mapLat) && Number.isFinite(s.mapLng)),
    [stores],
  )

  const filteredRiders = useMemo(() => {
    return riders.filter((r) => {
      const hasGps = r.lastLat != null && r.lastLng != null
      if (filter === 'with_gps') return hasGps
      if (filter === 'available') return r.active && r.approvalStatus === 'approved'
      if (filter === 'delivering') return Boolean(r.currentOrderNumber)
      if (filter === 'unavailable') return !hasGps
      return true
    })
  }, [filter, riders])

  const ridersWithGps = useMemo(
    () => filteredRiders.filter((r) => r.lastLat != null && r.lastLng != null),
    [filteredRiders],
  )
  const ridersWithoutGps = useMemo(
    () => filteredRiders.filter((r) => r.lastLat == null || r.lastLng == null),
    [filteredRiders],
  )

  const bounds = useMemo(() => {
    const lats: number[] = []
    const lngs: number[] = []
    storesWithCoords.forEach((s) => {
      if (s.mapLat != null && s.mapLng != null) {
        lats.push(s.mapLat)
        lngs.push(s.mapLng)
      }
    })
    ridersWithGps.forEach((r) => {
      if (r.lastLat != null && r.lastLng != null) {
        lats.push(r.lastLat)
        lngs.push(r.lastLng)
      }
    })
    if (lats.length === 0 || lngs.length === 0) return null
    const minLat = Math.min(...lats)
    const maxLat = Math.max(...lats)
    const minLng = Math.min(...lngs)
    const maxLng = Math.max(...lngs)
    const latSpan = Math.max(0.02, maxLat - minLat)
    const lngSpan = Math.max(0.02, maxLng - minLng)
    const padLat = latSpan * 0.18
    const padLng = lngSpan * 0.18
    return {
      minLat: minLat - padLat,
      maxLat: maxLat + padLat,
      minLng: minLng - padLng,
      maxLng: maxLng + padLng,
    }
  }, [ridersWithGps, storesWithCoords])

  const W = 680
  const H = 340

  const project = (lat: number, lng: number) => {
    if (!bounds) return { x: W / 2, y: H / 2 }
    const cx = ((lng - bounds.minLng) / Math.max(0.0001, bounds.maxLng - bounds.minLng)) * (W - 72) + 36
    const cy = H - 32 - ((lat - bounds.minLat) / Math.max(0.0001, bounds.maxLat - bounds.minLat)) * (H - 64)
    const zx = W / 2 + (cx - W / 2) * zoom
    const zy = H / 2 + (cy - H / 2) * zoom
    return { x: zx, y: zy }
  }

  const selectedRider =
    riders.find((r) => r.id === selectedId) ??
    ridersWithGps[0] ??
    filteredRiders[0] ??
    null

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="block-head" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ margin: 0 }}>Live rider tracking map</h3>
          <p className="sub" style={{ margin: '4px 0 0' }}>
            Real GPS coordinates (`lastLat`, `lastLng`, `lastLocationAt`) and verified pharmacy pins. No synthetic locations.
          </p>
        </div>
        <div className="btn-row" style={{ flexWrap: 'wrap', gap: 6 }}>
          <button type="button" className="btn-soft" onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.3).toFixed(1))))} title="Zoom in">
            <ZoomIn size={14} />
          </button>
          <button type="button" className="btn-soft" onClick={() => setZoom((z) => Math.max(0.8, Number((z - 0.3).toFixed(1))))} title="Zoom out">
            <ZoomOut size={14} />
          </button>
          <button type="button" className="btn-soft" onClick={() => setZoom(1)} title="Reset view">
            <LocateFixed size={14} /> Reset
          </button>
          {onRefresh ? (
            <button type="button" className="btn-soft" onClick={onRefresh} disabled={refreshing}>
              <RefreshCw size={14} /> {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          ) : null}
        </div>
      </div>

      <div className="btn-row mt" style={{ flexWrap: 'wrap', gap: 6 }}>
        {([
          { id: 'all', label: `All (${riders.length})` },
          { id: 'with_gps', label: `With GPS (${riders.filter((r) => r.lastLat != null && r.lastLng != null).length})` },
          { id: 'available', label: `Available (${riders.filter((r) => r.active && r.approvalStatus === 'approved').length})` },
          { id: 'delivering', label: `Delivering (${riders.filter((r) => Boolean(r.currentOrderNumber)).length})` },
          { id: 'unavailable', label: `No GPS (${riders.filter((r) => r.lastLat == null || r.lastLng == null).length})` },
        ] as const).map((item) => (
          <button
            key={item.id}
            type="button"
            className={filter === item.id ? 'chip is-on' : 'chip'}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="rider-map-grid mt">
        <div className="rider-map-canvas-wrap">
          {!bounds ? (
            <div className="empty" style={{ padding: 36 }}>
              No store or rider GPS coordinates recorded yet.
            </div>
          ) : (
            <svg className="rider-map-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Live rider GPS map">
              {/* Coordinate grid */}
              {[0.2, 0.4, 0.6, 0.8].map((step) => (
                <g key={step}>
                  <line x1="0" x2={W} y1={H * step} y2={H * step} stroke="var(--line)" strokeDasharray="3 4" />
                  <line y1="0" y2={H} x1={W * step} x2={W * step} stroke="var(--line)" strokeDasharray="3 4" />
                </g>
              ))}

              {/* Route lines from primary store to rider live GPS */}
              {ridersWithGps.map((rider) => {
                const store = storesWithCoords.find((s) => s.id === rider.storeId)
                if (!store || store.mapLat == null || store.mapLng == null || rider.lastLat == null || rider.lastLng == null) {
                  return null
                }
                const a = project(store.mapLat, store.mapLng)
                const b = project(rider.lastLat, rider.lastLng)
                return (
                  <line
                    key={`route-${rider.id}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="var(--teal)"
                    strokeWidth="1.6"
                    strokeDasharray="4 4"
                    opacity={selectedRider?.id === rider.id ? 0.95 : 0.45}
                  />
                )
              })}

              {/* Store pins */}
              {storesWithCoords.map((store) => {
                if (store.mapLat == null || store.mapLng == null) return null
                const pt = project(store.mapLat, store.mapLng)
                return (
                  <g key={`store-${store.id}`} transform={`translate(${pt.x}, ${pt.y})`}>
                    <rect x="-15" y="-11" width="30" height="22" rx="6" fill="var(--card)" stroke="var(--blue)" strokeWidth="1.8" />
                    <text x="0" y="3" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--blue)">
                      {store.code}
                    </text>
                  </g>
                )
              })}

              {/* Rider GPS pins */}
              {ridersWithGps.map((rider) => {
                if (rider.lastLat == null || rider.lastLng == null) return null
                const pt = project(rider.lastLat, rider.lastLng)
                const gps = gpsFreshness(rider.lastLocationAt, rider.lastLat, rider.lastLng)
                const fill = gps.tone === 'on' ? '#0f766e' : gps.tone === 'warn' ? '#d97706' : '#64748b'
                const isSelected = selectedRider?.id === rider.id
                return (
                  <g
                    key={`rider-${rider.id}`}
                    transform={`translate(${pt.x}, ${pt.y})`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedId(rider.id)}
                  >
                    {rider.currentOrderNumber ? (
                      <circle r={isSelected ? 15 : 12} fill="none" stroke={fill} strokeWidth="1.8" opacity="0.45" />
                    ) : null}
                    <circle
                      r={isSelected ? 9 : 7}
                      fill={fill}
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                    <text x="0" y="-13" textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--ink)">
                      {rider.name.split(' ')[0]}
                    </text>
                  </g>
                )
              })}
            </svg>
          )}
          <div className="rider-map-legend">
            <span><i style={{ background: 'var(--blue)' }} /> Store pin</span>
            <span><i style={{ background: '#0f766e' }} /> Fresh GPS (≤ 2m)</span>
            <span><i style={{ background: '#d97706' }} /> Stale GPS (&gt; 2m)</span>
            <span><i style={{ background: 'var(--muted)' }} /> {ridersWithoutGps.length} riders without GPS</span>
          </div>
        </div>

        <div className="rider-map-side">
          {selectedRider ? (
            <div className="rider-map-detail">
              <div className="block-head" style={{ marginBottom: 8 }}>
                <div>
                  <strong style={{ fontSize: 15 }}>{selectedRider.name}</strong>
                  <div className="sub">{selectedRider.storeName || selectedRider.preferredStoreName || 'Unassigned store'}</div>
                </div>
                <span className={selectedRider.active ? 'tag on' : 'tag off'}>
                  {selectedRider.active ? 'Active' : 'Inactive'}
                </span>
              </div>

              <div className="rider-map-kv">
                <span>GPS status</span>
                {(() => {
                  const g = gpsFreshness(selectedRider.lastLocationAt, selectedRider.lastLat, selectedRider.lastLng)
                  return <span className={g.tone === 'on' ? 'tag on' : g.tone === 'warn' ? 'tag' : 'tag off'}>{g.label}</span>
                })()}
              </div>
              <div className="rider-map-kv">
                <span>Coordinates</span>
                <strong>
                  {selectedRider.lastLat != null && selectedRider.lastLng != null
                    ? `${selectedRider.lastLat.toFixed(5)}, ${selectedRider.lastLng.toFixed(5)}`
                    : 'Not recorded'}
                </strong>
              </div>
              <div className="rider-map-kv">
                <span>Last update</span>
                <span>{selectedRider.lastLocationAt ? formatWhen(selectedRider.lastLocationAt) : '—'}</span>
              </div>
              <div className="rider-map-kv">
                <span>Assigned order</span>
                <strong>
                  {selectedRider.currentOrderNumber
                    ? `${selectedRider.currentOrderNumber} (${selectedRider.currentOrderStatus || 'active'})`
                    : 'None'}
                </strong>
              </div>
              {selectedRider.currentOrderAddress ? (
                <div className="sub" style={{ marginTop: 6 }}>
                  <MapPin size={12} style={{ verticalAlign: 'middle' }} /> {selectedRider.currentOrderAddress}
                </div>
              ) : null}

              <div className="btn-row mt">
                <button type="button" className="btn-dark" onClick={() => onSelectRider(selectedRider.id)}>
                  <Navigation size={13} /> Open rider details
                </button>
              </div>
            </div>
          ) : (
            <div className="empty">No riders match the current filter.</div>
          )}

          {ridersWithoutGps.length > 0 ? (
            <div className="rider-map-nogps">
              <div className="sub" style={{ fontWeight: 600, marginBottom: 6 }}>
                Unavailable GPS ({ridersWithoutGps.length})
              </div>
              <div className="rider-map-nogps-list">
                {ridersWithoutGps.slice(0, 6).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className={selectedRider?.id === r.id ? 'overview-drill-row is-on' : 'overview-drill-row'}
                    onClick={() => setSelectedId(r.id)}
                  >
                    <div className="limit-top">
                      <span>{r.name}</span>
                      <span className="sub">{r.active ? 'Active · No GPS' : 'Inactive'}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
