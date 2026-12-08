/** Pakistan Google Maps helpers for Admin portal. */

export const PAKISTAN_MAP_CENTER = {
  latitude: 24.8607,
  longitude: 67.0011,
} as const

export const PAKISTAN_BOUNDS = {
  south: 23.6,
  west: 60.85,
  north: 37.2,
  east: 77.15,
} as const

export function isPakistanMapPair(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= PAKISTAN_BOUNDS.south &&
    lat <= PAKISTAN_BOUNDS.north &&
    lng >= PAKISTAN_BOUNDS.west &&
    lng <= PAKISTAN_BOUNDS.east
  )
}

export function pakistanBiasedQuery(address?: string | null): string {
  const raw = String(address || '').trim()
  if (!raw) return 'Pakistan'
  if (/pakistan|\bpk\b/i.test(raw)) return raw
  return `${raw}, Pakistan`
}

export function googleMapsSearchUrl(input: {
  address?: string | null
  lat?: number | null
  lng?: number | null
}): string {
  const hasCoords =
    typeof input.lat === 'number' &&
    typeof input.lng === 'number' &&
    Number.isFinite(input.lat) &&
    Number.isFinite(input.lng)
  const query = hasCoords
    ? `${input.lat},${input.lng}`
    : pakistanBiasedQuery(input.address)
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}&hl=en&gl=pk`
}

/** Embeddable Google Maps preview (Pakistan). */
export function googleMapsEmbedUrl(input: {
  lat?: number | null
  lng?: number | null
  address?: string | null
  zoom?: number
}): string {
  const zoom = input.zoom ?? 15
  const hasCoords =
    typeof input.lat === 'number' &&
    typeof input.lng === 'number' &&
    Number.isFinite(input.lat) &&
    Number.isFinite(input.lng)
  const q = hasCoords
    ? `${input.lat},${input.lng}`
    : pakistanBiasedQuery(input.address)
  return `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=${zoom}&hl=en&gl=pk&output=embed`
}
