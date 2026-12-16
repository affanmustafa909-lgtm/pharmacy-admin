import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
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

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function RiderTrackingMap({
  riders,
  stores,
  onSelectRider,
  onRefresh,
  refreshing,
}: RiderTrackingMapProps) {
  const [filter, setFilter] = useState<MapFilter>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tileWarning, setTileWarning] = useState(false)

  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerGroupRef = useRef<L.LayerGroup | null>(null)
  const fittedOnceRef = useRef(false)

  const storesWithCoords = useMemo(
    () =>
      stores.filter(
        (s) =>
          s.mapLat != null &&
          s.mapLng != null &&
          Number.isFinite(s.mapLat) &&
          Number.isFinite(s.mapLng),
      ),
    [stores],
  )

  const filteredRiders = useMemo(() => {
    return riders.filter((r) => {
      const hasGps = r.lastLat != null && r.lastLng != null && Number.isFinite(r.lastLat) && Number.isFinite(r.lastLng)
      if (filter === 'with_gps') return hasGps
      if (filter === 'available') return r.active && r.approvalStatus === 'approved'
      if (filter === 'delivering') return Boolean(r.currentOrderNumber)
      if (filter === 'unavailable') return !hasGps
      return true
    })
  }, [filter, riders])

  const ridersWithGps = useMemo(
    () =>
      filteredRiders.filter(
        (r) =>
          r.lastLat != null &&
          r.lastLng != null &&
          Number.isFinite(r.lastLat) &&
          Number.isFinite(r.lastLng),
      ),
    [filteredRiders],
  )

  const ridersWithoutGps = useMemo(
    () =>
      filteredRiders.filter(
        (r) =>
          r.lastLat == null ||
          r.lastLng == null ||
          !Number.isFinite(r.lastLat) ||
          !Number.isFinite(r.lastLng),
      ),
    [filteredRiders],
  )

  const selectedRider =
    riders.find((r) => r.id === selectedId) ??
    ridersWithGps[0] ??
    filteredRiders[0] ??
    null

  const fitAllMarkers = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    const pts: L.LatLngExpression[] = []
    storesWithCoords.forEach((s) => {
      if (s.mapLat != null && s.mapLng != null) pts.push([s.mapLat, s.mapLng])
    })
    ridersWithGps.forEach((r) => {
      if (r.lastLat != null && r.lastLng != null) pts.push([r.lastLat, r.lastLng])
    })
    if (pts.length === 1) {
      map.setView(pts[0], 13, { animate: true })
    } else if (pts.length > 1) {
      map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 15, animate: true })
    } else {
      map.setView([24.8607, 67.0011], 11)
    }
  }, [ridersWithGps, storesWithCoords])

  // Initialize Leaflet map once
  useEffect(() => {
    const el = mapContainerRef.current
    if (!el || mapRef.current) return

    const map = L.map(el, {
      center: [24.8607, 67.0011],
      zoom: 11,
      zoomControl: false,
      attributionControl: true,
    })

    const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    })

    let errorCount = 0
    tiles.on('tileerror', () => {
      errorCount += 1
      if (errorCount >= 3) setTileWarning(true)
    })
    tiles.on('tileload', () => {
      errorCount = 0
      setTileWarning(false)
    })

    tiles.addTo(map)
    const group = L.layerGroup().addTo(map)

    mapRef.current = map
    layerGroupRef.current = group

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize()
    }, 120)

    return () => {
      window.clearTimeout(resizeTimer)
      map.remove()
      mapRef.current = null
      layerGroupRef.current = null
      fittedOnceRef.current = false
    }
  }, [])

  // Render real store & rider markers onto Leaflet layerGroup
  useEffect(() => {
    const map = mapRef.current
    const group = layerGroupRef.current
    if (!map || !group) return

    group.clearLayers()

    // Dotted route lines from primary store to rider live GPS
    ridersWithGps.forEach((rider) => {
      const store = storesWithCoords.find((s) => s.id === rider.storeId)
      if (!store || store.mapLat == null || store.mapLng == null || rider.lastLat == null || rider.lastLng == null) {
        return
      }
      L.polyline(
        [
          [store.mapLat, store.mapLng],
          [rider.lastLat, rider.lastLng],
        ],
        {
          color: '#0f766e',
          weight: selectedRider?.id === rider.id ? 2.5 : 1.5,
          dashArray: '5 5',
          opacity: selectedRider?.id === rider.id ? 0.9 : 0.45,
        },
      ).addTo(group)
    })

    // Store pins
    storesWithCoords.forEach((store) => {
      if (store.mapLat == null || store.mapLng == null) return
      const icon = L.divIcon({
        className: 'hera-map-store-pin',
        html: `<span>${escapeHtml(store.code || 'ST')}</span>`,
        iconSize: [34, 22],
        iconAnchor: [17, 11],
      })
      const marker = L.marker([store.mapLat, store.mapLng], { icon })
      marker.bindPopup(
        `<strong>${escapeHtml(store.name)}</strong><br/>${escapeHtml(store.city || store.address || '')}<br/><small>${store.mapLat.toFixed(5)}, ${store.mapLng.toFixed(5)}</small>`,
      )
      marker.addTo(group)
    })

    // Rider GPS pins
    ridersWithGps.forEach((rider) => {
      if (rider.lastLat == null || rider.lastLng == null) return
      const gps = gpsFreshness(rider.lastLocationAt, rider.lastLat, rider.lastLng)
      const toneClass = gps.tone === 'on' ? 'fresh' : gps.tone === 'warn' ? 'stale' : 'off'
      const isSelected = selectedRider?.id === rider.id
      const deliveringClass = rider.currentOrderNumber ? 'is-delivering' : ''
      const selectedClass = isSelected ? 'is-selected' : ''
      const firstName = rider.name.split(' ')[0] || rider.name

      const icon = L.divIcon({
        className: `hera-map-rider-pin ${toneClass} ${deliveringClass} ${selectedClass}`,
        html: `<div class="hera-pin-dot"></div><span class="hera-pin-lbl">${escapeHtml(firstName)}</span>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      })

      const marker = L.marker([rider.lastLat, rider.lastLng], { icon })
      marker.on('click', () => {
        setSelectedId(rider.id)
      })
      marker.bindPopup(
        `<strong>${escapeHtml(rider.name)}</strong> (${escapeHtml(gps.label)})<br/>` +
          `${rider.currentOrderNumber ? `Order: ${escapeHtml(rider.currentOrderNumber)} (${escapeHtml(rider.currentOrderStatus || '')})<br/>` : 'No active order<br/>'}` +
          `<small>${rider.lastLat.toFixed(5)}, ${rider.lastLng.toFixed(5)}</small>`,
      )
      marker.addTo(group)
    })

    if (!fittedOnceRef.current && (storesWithCoords.length > 0 || ridersWithGps.length > 0)) {
      fittedOnceRef.current = true
      fitAllMarkers()
    }
  }, [fitAllMarkers, ridersWithGps, selectedRider?.id, storesWithCoords])

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="block-head" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ margin: 0 }}>Live rider tracking map</h3>
          <p className="sub" style={{ margin: '4px 0 0' }}>
            OpenStreetMap Pakistan view using stored store coordinates and rider GPS (`lastLat`, `lastLng`, `lastLocationAt`).
          </p>
        </div>
        <div className="btn-row" style={{ flexWrap: 'wrap', gap: 6 }}>
          <button
            type="button"
            className="btn-soft"
            onClick={() => mapRef.current?.zoomIn()}
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            className="btn-soft"
            onClick={() => mapRef.current?.zoomOut()}
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut size={14} />
          </button>
          <button
            type="button"
            className="btn-soft"
            onClick={fitAllMarkers}
            title="Fit to markers"
          >
            <LocateFixed size={14} /> Fit markers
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
          {tileWarning ? (
            <div className="sub" style={{ marginBottom: 8, color: '#d97706' }}>
              Map tiles could not be loaded (network/OSM unreachable). GPS markers and coordinates remain active.
            </div>
          ) : null}
          <div
            ref={mapContainerRef}
            className="rider-leaflet-container"
            role="region"
            aria-label="Interactive OpenStreetMap rider tracking map"
          />
          <div className="rider-map-legend">
            <span><i style={{ background: 'var(--blue)' }} /> Store pin ({storesWithCoords.length})</span>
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
                {selectedRider.lastLat != null && selectedRider.lastLng != null ? (
                  <button
                    type="button"
                    className="btn-soft"
                    onClick={() => mapRef.current?.setView([selectedRider.lastLat!, selectedRider.lastLng!], 15, { animate: true })}
                  >
                    <LocateFixed size={13} /> Center on rider
                  </button>
                ) : null}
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
