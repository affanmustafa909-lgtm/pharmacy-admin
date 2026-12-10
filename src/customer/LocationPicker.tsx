import { useEffect, useRef, useState } from 'react'

// Map: Leaflet + OpenStreetMap (requires an internet connection)
const LEAFLET = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4'
const KARACHI: [number, number] = [24.8607, 67.0011]

type Place = {
  displayName: string
  street: string
  subCity: string
  city: string
  latitude: number
  longitude: number
}

type Props = {
  request: (path: string, init?: RequestInit) => Promise<any>
  onSaved: (addressId: string, line: string) => void
}

function loadLeaflet(): Promise<any> {
  const w = window as any
  if (w.L) return Promise.resolve(w.L)
  if (!w.leafletLoading) {
    w.leafletLoading = new Promise((resolve, reject) => {
      const css = document.createElement('link')
      css.rel = 'stylesheet'
      css.href = `${LEAFLET}/leaflet.min.css`
      document.head.appendChild(css)
      const script = document.createElement('script')
      script.src = `${LEAFLET}/leaflet.min.js`
      script.onload = () => resolve(w.L)
      script.onerror = () => {
        w.leafletLoading = null
        script.remove()
        reject(new Error('The map could not be loaded. Please check your internet connection.'))
      }
      document.body.appendChild(script)
    })
  }
  return w.leafletLoading
}

const field = { width: '100%', padding: 10, marginTop: 8, boxSizing: 'border-box' as const }
const button = { padding: '10px 14px', marginTop: 8, cursor: 'pointer' }

export default function LocationPicker({ request, onSaved }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<any>(null)
  const marker = useRef<any>(null)
  const [pin, setPin] = useState<[number, number] | null>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Place[]>([])
  const [form, setForm] = useState({ recipientName: '', phone: '', houseNo: '', street: '', area: '', city: 'Karachi' })
  const [note, setNote] = useState('')
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)

  function change(key: keyof typeof form, value: string) {
    setForm(prev => ({ ...prev, [key]: value }))
    reset()
  }

  function reset() {
    setSaved(false)
    onSaved('', '')
  }

  function fill(place: Place) {
    setForm(prev => ({
      ...prev,
      street: place.street || prev.street,
      area: place.subCity || prev.area,
      city: place.city || prev.city,
    }))
  }

  function movePin(lat: number, lng: number, zoom?: number) {
    setPin([lat, lng])
    reset()
    marker.current?.setLatLng([lat, lng])
    map.current?.setView([lat, lng], zoom ?? map.current.getZoom())
  }

  async function pickPoint(lat: number, lng: number, zoom?: number) {
    movePin(lat, lng, zoom)
    try {
      const data = await request(`/addresses/reverse?lat=${lat}&lng=${lng}`)
      if (data.place) fill(data.place)
    } catch {
      setNote('The address could not be detected. Please enter it below.')
    }
  }

  const pickRef = useRef(pickPoint)
  pickRef.current = pickPoint

  useEffect(() => {
    let cancelled = false
    loadLeaflet()
      .then(L => {
        if (cancelled || !box.current || map.current) return
        map.current = L.map(box.current).setView(KARACHI, 12)
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19,
        }).addTo(map.current)
        marker.current = L.marker(KARACHI, { draggable: true }).addTo(map.current)
        map.current.on('click', (e: any) => void pickRef.current(e.latlng.lat, e.latlng.lng))
        marker.current.on('dragend', () => {
          const p = marker.current.getLatLng()
          void pickRef.current(p.lat, p.lng)
        })
      })
      .catch(err => setNote(err.message))
    return () => {
      cancelled = true
      map.current?.remove()
      map.current = null
    }
  }, [])

  async function search() {
    if (query.trim().length < 2) return
    setNote('')
    try {
      const data = await request(`/addresses/search?q=${encodeURIComponent(query.trim())}`)
      setResults(data.places || [])
      if (!data.places?.length) setNote('No places found. Please click on the map.')
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Search failed')
    }
  }

  function currentLocation() {
    setNote('Getting your location...')
    if (!navigator.geolocation) {
      setNote('Location is not supported in this browser. Please click on the map.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      pos => {
        setNote('Please check the pin and drag it if needed.')
        void pickPoint(pos.coords.latitude, pos.coords.longitude, 17)
      },
      () => setNote('Location permission was denied. Search for a place or click on the map.'),
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  async function confirm() {
    if (!pin) return setNote('Please select your location on the map first.')
    if (!form.recipientName.trim() || form.phone.trim().length < 8 || !form.street.trim() || !form.city.trim()) {
      return setNote('Please enter name, phone, street and city.')
    }
    setBusy(true)
    setNote('')
    try {
      const line = [form.houseNo, form.street, form.area, form.city].map(v => v.trim()).filter(Boolean).join(', ').slice(0, 240)
      const address = await request('/addresses', {
        method: 'POST',
        body: JSON.stringify({ label: 'Delivery', line, ...form, latitude: pin[0], longitude: pin[1] }),
      })
      setSaved(true)
      onSaved(address.id, line)
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'The address could not be saved')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ margin: '12px 0' }}>
      <strong>Delivery location</strong>
      <div style={{ display: 'flex', gap: 8 }}>
        <input
          style={field}
          value={query}
          placeholder="Search for a place, e.g. Gulshan Block 2"
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && void search()}
        />
        <button type="button" style={button} onClick={() => void search()}>Search</button>
      </div>
      {results.map(place => (
        <button
          type="button"
          key={`${place.latitude},${place.longitude}`}
          style={{ ...button, display: 'block', width: '100%', textAlign: 'left' }}
          onClick={() => {
            movePin(place.latitude, place.longitude, 16)
            fill(place)
            setResults([])
          }}
        >
          {place.displayName}
        </button>
      ))}
      <button type="button" style={button} onClick={currentLocation}>Use current location</button>
      <div ref={box} style={{ height: 300, marginTop: 8, borderRadius: 12, position: 'relative', zIndex: 0 }} />
      <input style={field} placeholder="Name" value={form.recipientName} onChange={e => change('recipientName', e.target.value)} />
      <input style={field} placeholder="Phone (03001234567)" value={form.phone} onChange={e => change('phone', e.target.value)} />
      <input style={field} placeholder="House / flat no." value={form.houseNo} onChange={e => change('houseNo', e.target.value)} />
      <input style={field} placeholder="Street" value={form.street} onChange={e => change('street', e.target.value)} />
      <input style={field} placeholder="Area" value={form.area} onChange={e => change('area', e.target.value)} />
      <input style={field} placeholder="City" value={form.city} onChange={e => change('city', e.target.value)} />
      <button type="button" style={button} disabled={busy} onClick={() => void confirm()}>
        {busy ? 'Saving...' : saved ? 'Location confirmed ✓' : 'Confirm location'}
      </button>
      {note ? <p style={{ color: '#9a6700' }}>{note}</p> : null}
    </div>
  )
}
