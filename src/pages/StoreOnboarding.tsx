import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useDashboard } from '../context/DashboardContext'
import { apiFetch } from '../services/http'

/**
 * Full-page store onboarding.
 * Create mode collects the store, owner, licence and tax details plus documents and photos.
 * Edit mode (storeId given) manages the same compliance data for an existing store.
 */

interface DocumentKindInfo {
  kind: string
  label: string
  required: boolean
  multiple: boolean
}

interface StoreDocumentRow {
  id: string
  kind: string
  fileName: string
  mimeType: string
  sizeBytes: number
  createdAt: string
}

interface ComplianceData {
  storeId: string
  name: string
  city: string
  country: string
  mapLat: number | null
  mapLng: number | null
  deliveryCities: string[]
  acceptingOrders: boolean
  ownerName: string
  ownerCnic: string
  ownerPhone: string
  ownerEmail: string
  licenseNumber: string
  licenseAuthority: string
  licenseExpiry: string
  licenseExpired: boolean
  ntn: string
  strn: string
  shopRegistrationNo: string
  pharmacistRegNo: string
  verificationStatus: 'pending' | 'verified' | 'rejected'
  verificationNote: string
  missingRequired: string[]
  kinds: DocumentKindInfo[]
  documents: StoreDocumentRow[]
}

const API = '/admin/store-compliance'
const MAX_FILE_BYTES = 5 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

// Mirrors the backend list so the form can render before the first server response.
const DEFAULT_KINDS: DocumentKindInfo[] = [
  { kind: 'drug_sale_license', label: 'Drug sale licence', required: true, multiple: false },
  { kind: 'ntn_certificate', label: 'NTN certificate', required: true, multiple: false },
  { kind: 'shop_registration', label: 'Shop or business registration', required: false, multiple: false },
  { kind: 'storefront_photo', label: 'Storefront photo', required: true, multiple: false },
]

const emptyDetails = () => ({
  code: '',
  name: '',
  address: '',
  city: '',
  country: 'Pakistan',
  mapLat: '',
  mapLng: '',
  deliveryCities: '',
  acceptingOrders: true,
  openUntil: '9:00 PM',
  phone: '',
  pharmacist: '',
  standardDelivery: '3.50',
  expressDelivery: '6.50',
  ownerName: '',
  ownerCnic: '',
  ownerPhone: '',
  ownerEmail: '',
  licenseNumber: '',
  licenseAuthority: '',
  licenseExpiry: '',
  ntn: '',
  strn: '',
  shopRegistrationNo: '',
  pharmacistRegNo: '',
  verificationStatus: 'pending' as ComplianceData['verificationStatus'],
  verificationNote: '',
})

type Details = ReturnType<typeof emptyDetails>

function normalizeCode(code: string) {
  return code.trim().toUpperCase()
}

function phoneHint(phone: string) {
  if (!phone.trim()) return ''
  return /^\+?[\d\s().-]{7,}$/.test(phone.trim()) ? '' : 'Use digits, spaces, or +country code.'
}

function cnicHint(value: string) {
  if (!value.trim()) return ''
  return /^\d{5}-?\d{7}-?\d$/.test(value.trim()) ? '' : 'CNIC must be 13 digits, e.g. 42101-1234567-1.'
}

function ntnHint(value: string) {
  if (!value.trim()) return ''
  return /^[\d-]{7,15}$/.test(value.trim()) ? '' : 'NTN must be 7 to 13 digits.'
}

function emailHint(value: string) {
  if (!value.trim()) return ''
  return /^\S+@\S+\.\S+$/.test(value.trim()) ? '' : 'Enter a valid email address.'
}

/** Reads coordinates from a pasted Google Maps link or a plain "lat, lng" pair. */
function parseMapsInput(text: string): { lat: string; lng: string } | null {
  const value = text.trim()
  const patterns = [
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|ll|query|destination)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/,
    /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/,
  ]
  for (const pattern of patterns) {
    const match = value.match(pattern)
    if (match) return { lat: match[1], lng: match[2] }
  }
  return null
}

function pinHint(lat: string, lng: string) {
  if (!lat.trim() && !lng.trim()) return ''
  const la = Number(lat)
  const lo = Number(lng)
  if (!lat.trim() || !lng.trim() || !Number.isFinite(la) || !Number.isFinite(lo)) return 'Enter both latitude and longitude as numbers.'
  if (la < -90 || la > 90 || lo < -180 || lo > 180) return 'Latitude must be -90 to 90 and longitude -180 to 180.'
  return ''
}

function outsidePakistan(lat: string, lng: string) {
  const la = Number(lat)
  const lo = Number(lng)
  return Number.isFinite(la) && Number.isFinite(lo) && (la < 23 || la > 37.5 || lo < 60 || lo > 77.5)
}

function fileProblem(file: File) {
  if (!ALLOWED_TYPES.includes(file.type)) return 'Upload a JPG, PNG, WebP or PDF file.'
  if (file.size > MAX_FILE_BYTES) return 'File is too large (max 5 MB).'
  return ''
}

function sizeLabel(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

const grid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 0, columnGap: 16 }
const hintStyle: CSSProperties = { color: '#b42318', fontSize: 12, fontWeight: 500 }

/** Loads a private store picture through the authenticated API and shows it as a thumbnail. */
function PictureThumb({ storeId, doc }: { storeId: string; doc: StoreDocumentRow }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (!doc.mimeType.startsWith('image/')) return undefined
    let url = ''
    let cancelled = false
    void apiFetch(`${API}/${encodeURIComponent(storeId)}/documents/${encodeURIComponent(doc.id)}/file`)
      .then((blob) => {
        if (cancelled) return
        url = URL.createObjectURL(blob as Blob)
        setSrc(url)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [storeId, doc.id, doc.mimeType])
  if (!src) return null
  return <img src={src} alt={doc.fileName} style={{ width: 120, height: 120, objectFit: 'cover', borderRadius: 10, marginRight: 8 }} />
}

export function StoreOnboardingPage({ storeId, onClose }: { storeId?: string; onClose: () => void }) {
  const { snapshot, createPharmacy, notify, reload } = useDashboard()
  const [currentId, setCurrentId] = useState(storeId ?? '')
  const [details, setDetails] = useState<Details>(emptyDetails)
  const [saveAsDraft, setSaveAsDraft] = useState(true)
  const [server, setServer] = useState<ComplianceData | null>(null)
  const [staged, setStaged] = useState<Record<string, File[]>>({})
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState('')

  const editing = Boolean(currentId)
  const kinds = server?.kinds ?? DEFAULT_KINDS

  const loadCompliance = useCallback(async (id: string) => {
    try {
      const data = (await apiFetch(`${API}/${encodeURIComponent(id)}`)) as ComplianceData
      setServer(data)
      setLoadError('')
      setDetails((current) => ({
        ...current,
        city: data.city,
        country: data.country || 'Pakistan',
        mapLat: data.mapLat == null ? '' : String(data.mapLat),
        mapLng: data.mapLng == null ? '' : String(data.mapLng),
        deliveryCities: data.deliveryCities.join(', '),
        acceptingOrders: data.acceptingOrders,
        ownerName: data.ownerName,
        ownerCnic: data.ownerCnic,
        ownerPhone: data.ownerPhone,
        ownerEmail: data.ownerEmail,
        licenseNumber: data.licenseNumber,
        licenseAuthority: data.licenseAuthority,
        licenseExpiry: data.licenseExpiry,
        ntn: data.ntn,
        strn: data.strn,
        shopRegistrationNo: data.shopRegistrationNo,
        pharmacistRegNo: data.pharmacistRegNo,
        verificationStatus: data.verificationStatus,
        verificationNote: data.verificationNote,
      }))
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load store details')
    }
  }, [])

  useEffect(() => {
    if (currentId) void loadCompliance(currentId)
  }, [currentId, loadCompliance])

  const storeName = snapshot?.pharmacies.find((item) => item.id === currentId)?.name ?? server?.name ?? ''
  const codeTaken = useMemo(() => {
    const needle = normalizeCode(details.code)
    return Boolean(needle) && Boolean(snapshot?.pharmacies.some((item) => normalizeCode(item.code ?? '') === needle))
  }, [details.code, snapshot])

  const problems = {
    phone: phoneHint(details.phone),
    pin: pinHint(details.mapLat, details.mapLng),
    ownerPhone: phoneHint(details.ownerPhone),
    cnic: cnicHint(details.ownerCnic),
    ntn: ntnHint(details.ntn),
    email: emailHint(details.ownerEmail),
  }

  function set<K extends keyof Details>(key: K, value: Details[K]) {
    setDetails((current) => ({ ...current, [key]: value }))
  }

  const [mapsText, setMapsText] = useState('')
  function applyMapsLink() {
    const found = parseMapsInput(mapsText)
    if (!found) {
      notify('Could not read coordinates. Paste the full Google Maps link, or type "latitude, longitude".')
      return
    }
    setDetails((current) => ({ ...current, mapLat: found.lat, mapLng: found.lng }))
    setMapsText('')
  }
  const hasPin = !problems.pin && details.mapLat.trim() !== '' && details.mapLng.trim() !== ''

  function stageFiles(kind: DocumentKindInfo, list: FileList | null) {
    if (!list || list.length === 0) return
    const files = Array.from(list)
    const bad = files.map(fileProblem).find(Boolean)
    if (bad) {
      notify(bad)
      return
    }
    setStaged((current) => ({
      ...current,
      [kind.kind]: kind.multiple ? [...(current[kind.kind] ?? []), ...files] : [files[0]],
    }))
  }

  function unstage(kind: string, index: number) {
    setStaged((current) => ({ ...current, [kind]: (current[kind] ?? []).filter((_, i) => i !== index) }))
  }

  async function viewDocument(doc: StoreDocumentRow) {
    try {
      const blob = (await apiFetch(`${API}/${encodeURIComponent(currentId)}/documents/${encodeURIComponent(doc.id)}/file`)) as Blob
      window.open(URL.createObjectURL(blob), '_blank', 'noopener')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not open the file')
    }
  }

  async function removeDocument(doc: StoreDocumentRow) {
    if (!window.confirm(`Delete ${doc.fileName}?`)) return
    try {
      await apiFetch(`${API}/${encodeURIComponent(currentId)}/documents/${encodeURIComponent(doc.id)}`, { method: 'DELETE' })
      await loadCompliance(currentId)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete the file')
    }
  }

  function validate() {
    if (!editing) {
      if (!details.name.trim() || !details.code.trim() || !details.address.trim()) return 'Enter store name, code and address'
      if (codeTaken) return 'Store code must be unique'
    }
    return problems.pin || problems.phone || problems.ownerPhone || problems.cnic || problems.ntn || problems.email || ''
  }

  async function save() {
    const problem = validate()
    if (problem) {
      notify(problem)
      return
    }
    setSaving(true)
    let id = currentId
    try {
      if (!id) {
        const created = await createPharmacy({
          code: normalizeCode(details.code),
          name: details.name.trim(),
          address: details.address.trim(),
          openUntil: details.openUntil.trim() || '9:00 PM',
          phone: details.phone.trim(),
          pharmacist: details.pharmacist.trim(),
          standardDelivery: Number(details.standardDelivery) || 0,
          expressDelivery: Number(details.expressDelivery) || 0,
          status: saveAsDraft ? 'draft' : 'active',
        })
        if (!created) return
        id = created
        setCurrentId(created)
      }

      await apiFetch(`${API}/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          city: details.city.trim(),
          country: details.country.trim() || 'Pakistan',
          mapLat: details.mapLat.trim() ? Number(details.mapLat) : null,
          mapLng: details.mapLng.trim() ? Number(details.mapLng) : null,
          deliveryCities: details.deliveryCities.split(',').map((city) => city.trim()).filter(Boolean),
          acceptingOrders: details.acceptingOrders,
          ownerName: details.ownerName.trim(),
          ownerCnic: details.ownerCnic.trim(),
          ownerPhone: details.ownerPhone.trim(),
          ownerEmail: details.ownerEmail.trim(),
          licenseNumber: details.licenseNumber.trim(),
          licenseAuthority: details.licenseAuthority.trim(),
          licenseExpiry: details.licenseExpiry,
          ntn: details.ntn.trim(),
          strn: details.strn.trim(),
          shopRegistrationNo: details.shopRegistrationNo.trim(),
          pharmacistRegNo: details.pharmacistRegNo.trim(),
          ...(editing ? { verificationStatus: details.verificationStatus, verificationNote: details.verificationNote.trim() } : {}),
        }),
      })

      const failed: string[] = []
      for (const [kind, files] of Object.entries(staged)) {
        for (const file of files) {
          try {
            const form = new FormData()
            form.append('kind', kind)
            form.append('file', file)
            await apiFetch(`${API}/${encodeURIComponent(id)}/documents`, { method: 'POST', body: form })
          } catch (err) {
            failed.push(`${file.name}: ${err instanceof Error ? err.message : 'upload failed'}`)
          }
        }
      }

      setStaged({})
      await loadCompliance(id)
      await reload()
      if (failed.length > 0) {
        notify(`Saved, but some files failed: ${failed.join('; ')}`)
        return
      }
      notify('Store details saved')
      if (!editing) onClose()
    } catch (err) {
      notify(
        id && !editing
          ? `Store was created, but details were not saved: ${err instanceof Error ? err.message : 'error'}. Save again to retry.`
          : err instanceof Error
            ? err.message
            : 'Could not save store details',
      )
    } finally {
      setSaving(false)
    }
  }

  const documentsFor = (kind: string) => server?.documents.filter((doc) => doc.kind === kind) ?? []

  return (
    <div>
      <div className="page-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1>{editing ? `Licence & documents${storeName ? ` - ${storeName}` : ''}` : 'Add store'}</h1>
          <p className="sub">
            {editing
              ? 'Owner, licence and tax details and the documents kept for this store. Files are private and only the main admin can open them.'
              : 'Enter the store details and attach the required documents. New stores start as draft until you publish.'}
          </p>
        </div>
        <button className="btn-soft" type="button" onClick={onClose}>
          Back to stores
        </button>
      </div>

      {loadError ? <p style={hintStyle} role="alert">{loadError}</p> : null}

      {editing && server && server.missingRequired.length > 0 ? (
        <section className="card" style={{ borderLeft: '4px solid #d97706' }}>
          <strong>Still missing</strong>
          <p className="sub">{server.missingRequired.join(', ')}</p>
        </section>
      ) : null}
      {editing && server?.licenseExpired ? (
        <section className="card" style={{ borderLeft: '4px solid #b42318' }}>
          <strong>The licence has expired.</strong>
          <p className="sub">Ask the owner for a renewed licence and upload it below.</p>
        </section>
      ) : null}

      {!editing ? (
        <section className="card">
          <h2 className="section-title">1. Store details</h2>
          <div style={grid}>
            <label className="field">
              Store name *
              <input value={details.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Hera Gulshan Pharmacy" />
            </label>
            <label className="field">
              Store code *
              <input value={details.code} onChange={(e) => set('code', e.target.value)} placeholder="e.g. GUL01" maxLength={12} />
              {codeTaken ? <span style={hintStyle}>This code is already used.</span> : null}
            </label>
            <label className="field">
              Address *
              <input value={details.address} onChange={(e) => set('address', e.target.value)} placeholder="Shop no, street, area" />
            </label>
            <label className="field">
              Store phone
              <input value={details.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+92 300 1234567" />
              {problems.phone ? <span style={hintStyle}>{problems.phone}</span> : null}
            </label>
            <label className="field">
              Open until
              <input value={details.openUntil} onChange={(e) => set('openUntil', e.target.value)} />
            </label>
            <label className="field">
              Pharmacist name
              <input value={details.pharmacist} onChange={(e) => set('pharmacist', e.target.value)} />
            </label>
            <label className="field">
              Standard delivery fee
              <input type="number" min="0" step="0.01" value={details.standardDelivery} onChange={(e) => set('standardDelivery', e.target.value)} />
            </label>
            <label className="field">
              Express delivery fee
              <input type="number" min="0" step="0.01" value={details.expressDelivery} onChange={(e) => set('expressDelivery', e.target.value)} />
            </label>
          </div>
          <label className="field" style={{ display: 'flex', gap: 8, alignItems: 'center', gridTemplateColumns: 'none' }}>
            <input type="checkbox" checked={saveAsDraft} onChange={(e) => setSaveAsDraft(e.target.checked)} style={{ width: 'auto' }} />
            Save as draft (customers cannot see it until you publish)
          </label>
        </section>
      ) : null}

      <section className="card">
        <h2 className="section-title">{editing ? '1' : '2'}. Location and delivery</h2>
        <p className="sub">Open the store on Google Maps, right-click the exact spot and copy the coordinates, or paste the full Google Maps link below.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
          <label className="field" style={{ flex: 1, minWidth: 260 }}>
            Paste Google Maps link or "latitude, longitude"
            <input value={mapsText} onChange={(e) => setMapsText(e.target.value)} placeholder="https://www.google.com/maps/@24.8607,67.0011,17z" />
          </label>
          <button className="btn-soft" type="button" onClick={applyMapsLink}>Use this location</button>
        </div>
        <div style={grid}>
          <label className="field">
            City
            <input value={details.city} onChange={(e) => set('city', e.target.value)} placeholder="e.g. Karachi" />
          </label>
          <label className="field">
            Country
            <input value={details.country} onChange={(e) => set('country', e.target.value)} placeholder="Pakistan" />
          </label>
          <label className="field">
            Latitude
            <input value={details.mapLat} onChange={(e) => set('mapLat', e.target.value)} placeholder="24.8607" inputMode="decimal" />
          </label>
          <label className="field">
            Longitude
            <input value={details.mapLng} onChange={(e) => set('mapLng', e.target.value)} placeholder="67.0011" inputMode="decimal" />
          </label>
        </div>
        {problems.pin ? <span style={hintStyle}>{problems.pin}</span> : null}
        {hasPin && outsidePakistan(details.mapLat, details.mapLng) ? (
          <p style={hintStyle}>These coordinates are outside Pakistan. Check that latitude and longitude are not swapped.</p>
        ) : null}
        {hasPin ? (
          <div style={{ margin: '12px 0' }}>
            <iframe
              title="Store location on Google Maps"
              width="100%"
              height="260"
              style={{ border: 0, borderRadius: 12 }}
              loading="lazy"
              src={`https://maps.google.com/maps?q=${encodeURIComponent(`${details.mapLat},${details.mapLng}`)}&z=16&output=embed`}
            />
            <a href={`https://www.google.com/maps?q=${encodeURIComponent(`${details.mapLat},${details.mapLng}`)}`} target="_blank" rel="noopener noreferrer">
              Open in Google Maps
            </a>
          </div>
        ) : null}
        <label className="field">
          Delivery cities (comma separated; leave empty for no restriction)
          <input value={details.deliveryCities} onChange={(e) => set('deliveryCities', e.target.value)} placeholder="Karachi, Hyderabad" />
        </label>
        <label className="field" style={{ display: 'flex', gap: 8, alignItems: 'center', gridTemplateColumns: 'none' }}>
          <input type="checkbox" checked={details.acceptingOrders} onChange={(e) => set('acceptingOrders', e.target.checked)} style={{ width: 'auto' }} />
          Accepting orders (turn off to pause new orders for this store)
        </label>
      </section>

      <section className="card">
        <h2 className="section-title">{editing ? '2' : '3'}. Owner</h2>
        <div style={grid}>
          <label className="field">
            Owner full name
            <input value={details.ownerName} onChange={(e) => set('ownerName', e.target.value)} />
          </label>
          <label className="field">
            Owner CNIC
            <input value={details.ownerCnic} onChange={(e) => set('ownerCnic', e.target.value)} placeholder="42101-1234567-1" inputMode="numeric" />
            {problems.cnic ? <span style={hintStyle}>{problems.cnic}</span> : null}
          </label>
          <label className="field">
            Owner phone
            <input value={details.ownerPhone} onChange={(e) => set('ownerPhone', e.target.value)} placeholder="+92 300 1234567" />
            {problems.ownerPhone ? <span style={hintStyle}>{problems.ownerPhone}</span> : null}
          </label>
          <label className="field">
            Owner email
            <input type="email" value={details.ownerEmail} onChange={(e) => set('ownerEmail', e.target.value)} />
            {problems.email ? <span style={hintStyle}>{problems.email}</span> : null}
          </label>
        </div>
      </section>

      <section className="card">
        <h2 className="section-title">{editing ? '3' : '4'}. Licence, tax and pharmacist</h2>
        <div style={grid}>
          <label className="field">
            Drug sale licence number
            <input value={details.licenseNumber} onChange={(e) => set('licenseNumber', e.target.value)} />
          </label>
          <label className="field">
            Issuing authority
            <input value={details.licenseAuthority} onChange={(e) => set('licenseAuthority', e.target.value)} placeholder="e.g. Provincial Health Department / DRAP" />
          </label>
          <label className="field">
            Licence expiry date
            <input type="date" value={details.licenseExpiry} onChange={(e) => set('licenseExpiry', e.target.value)} />
          </label>
          <label className="field">
            NTN
            <input value={details.ntn} onChange={(e) => set('ntn', e.target.value)} placeholder="1234567-8" />
            {problems.ntn ? <span style={hintStyle}>{problems.ntn}</span> : null}
          </label>
          <label className="field">
            Sales tax registration (STRN), if any
            <input value={details.strn} onChange={(e) => set('strn', e.target.value)} />
          </label>
          <label className="field">
            Shop / business registration no.
            <input value={details.shopRegistrationNo} onChange={(e) => set('shopRegistrationNo', e.target.value)} />
          </label>
          <label className="field">
            Pharmacist registration no. (Pharmacy Council)
            <input value={details.pharmacistRegNo} onChange={(e) => set('pharmacistRegNo', e.target.value)} />
          </label>
        </div>
      </section>

      <section className="card">
        <h2 className="section-title">{editing ? '4' : '5'}. Documents and photos</h2>
        <p className="sub">JPG, PNG, WebP or PDF, up to 5 MB each. Files are stored privately.</p>
        {kinds.map((kind) => {
          const saved = documentsFor(kind.kind)
          const pending = staged[kind.kind] ?? []
          return (
            <div key={kind.kind} style={{ borderTop: '1px solid var(--border, #e5e7eb)', padding: '12px 0' }}>
              <strong>
                {kind.label}
                {kind.required ? ' *' : ''}
              </strong>
              {kind.kind.endsWith('_photo') && saved.length > 0 ? (
                <div style={{ margin: '8px 0' }}>
                  {saved.map((doc) => (
                    <PictureThumb key={doc.id} storeId={currentId} doc={doc} />
                  ))}
                </div>
              ) : null}
              {saved.map((doc) => (
                <p key={doc.id} className="sub" style={{ margin: '6px 0' }}>
                  {doc.fileName} ({sizeLabel(doc.sizeBytes)}){' '}
                  <button type="button" className="btn-soft" onClick={() => void viewDocument(doc)}>
                    View
                  </button>{' '}
                  <button type="button" className="btn-soft" onClick={() => void removeDocument(doc)}>
                    Delete
                  </button>
                </p>
              ))}
              {pending.map((file, index) => (
                <p key={`${file.name}-${index}`} className="sub" style={{ margin: '6px 0' }}>
                  {file.name} ({sizeLabel(file.size)}) - will upload when you save{' '}
                  <button type="button" className="btn-soft" onClick={() => unstage(kind.kind, index)}>
                    Remove
                  </button>
                </p>
              ))}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                multiple={kind.multiple}
                aria-label={`Choose file for ${kind.label}`}
                onChange={(event) => {
                  stageFiles(kind, event.target.files)
                  event.target.value = ''
                }}
              />
            </div>
          )
        })}
      </section>

      {editing ? (
        <section className="card">
          <h2 className="section-title">5. Verification</h2>
          <p className="sub">Review the documents, then mark the store as verified or rejected.</p>
          <div style={grid}>
            <label className="field">
              Status
              <select value={details.verificationStatus} onChange={(e) => set('verificationStatus', e.target.value as Details['verificationStatus'])}>
                <option value="pending">Pending review</option>
                <option value="verified">Verified</option>
                <option value="rejected">Rejected</option>
              </select>
            </label>
            <label className="field">
              Note
              <input value={details.verificationNote} onChange={(e) => set('verificationNote', e.target.value)} placeholder="Reason or reminder" />
            </label>
          </div>
        </section>
      ) : null}

      <div className="btn-row" style={{ margin: '16px 0 40px' }}>
        <button className="btn-soft" type="button" onClick={onClose} disabled={saving}>
          Cancel
        </button>
        <button className="btn-dark" type="button" onClick={() => void save()} disabled={saving}>
          {saving ? 'Saving...' : editing ? 'Save changes' : saveAsDraft ? 'Save draft store' : 'Create store'}
        </button>
      </div>
    </div>
  )
}
