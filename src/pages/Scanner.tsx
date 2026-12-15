import { useCallback, useEffect, useMemo, useState } from 'react'
import { Printer, ScanBarcode } from 'lucide-react'
import { BarcodeLabelModal, CameraScanButton, type PrintableLabelItem } from '../components/BarcodeTools'
import { useDashboard } from '../context/DashboardContext'
import { money } from '../lib/format'
import { apiFetch } from '../services/http'

type Tab =
  | 'overview'
  | 'barcode'
  | 'pending'
  | 'duplicates'
  | 'uncertain'
  | 'reports'
  | 'assistance'
  | 'monographs'
  | 'interactions'
  | 'safety-audit'

type Overview = {
  stats: {
    pendingMedicines: number
    uncertainMatches: number
    duplicateReviews: number
    verifiedMedicines: number
    rejectedMedicines: number
    needsInformation: number
    incorrectInfoReports: number
    openAssistance: number
  }
  recentActivity: {
    scans: Array<{ id: string; method: string; status: string; matchLabel: string; barcode: string | null; createdAt: string }>
    pending: Array<{ id: string; status: string; nameHint: string; barcode: string | null; createdAt: string }>
    reports: Array<{ id: string; status: string; category: string; createdAt: string }>
  }
}

type PendingItem = {
  id: string
  status: string
  barcode: string | null
  nameHint: string
  brandHint: string
  genericHint: string
  strengthHint: string
  formHint: string
  manufacturerHint: string
  packSizeHint: string
  ocrText: string
  imageUrl?: string
  missingFields: unknown
  sourceRefs?: {
    method?: string
    ai?: {
      status?: string
      ok?: boolean
      provider?: string
      model?: string
      confidenceLevel?: string
      confidenceScore?: number
      uncertainFields?: string[]
      uncertaintyReason?: string
      expiryDate?: string | null
      batchNumber?: string | null
      errorMessage?: string | null
    }
  } | null
  reviewNotes: string
  linkedMedicineId: string | null
  uncertainDuplicateOfId: string | null
  linkedMedicine?: { id: string; canonicalName: string; strength: string; dosageForm: string } | null
  uncertainDuplicateOf?: PendingItem | null
  createdAt: string
  reviewedAt?: string | null
}

const TAB_GROUPS: Array<{
  group: string
  items: { id: Tab; label: string }[]
}> = [
  {
    group: 'Verification Queue',
    items: [
      { id: 'overview', label: 'Overview' },
      { id: 'barcode', label: 'Barcode & Labels' },
      { id: 'pending', label: 'Pending' },
      { id: 'duplicates', label: 'Duplicates' },
      { id: 'uncertain', label: 'Uncertain scans' },
    ],
  },
  {
    group: 'Customer Support',
    items: [
      { id: 'reports', label: 'Info reports' },
      { id: 'assistance', label: 'Assistance' },
    ],
  },
  {
    group: 'Clinical Safety',
    items: [
      { id: 'monographs', label: 'Medicine info' },
      { id: 'interactions', label: 'Interactions' },
      { id: 'safety-audit', label: 'Safety audit' },
    ],
  },
]

function statusBadgeClass(value: string) {
  const s = value.toLowerCase()
  if (['approved', 'verified', 'resolved', 'exact', 'linked'].includes(s)) return 'scan-badge scan-badge-teal'
  if (['pending', 'under_review', 'needs_review', 'possible', 'open', 'assigned', 'in_progress', 'investigating'].includes(s)) {
    return 'scan-badge scan-badge-amber'
  }
  if (['needs_information', 'pending_review', 'waiting_customer'].includes(s)) {
    return 'scan-badge scan-badge-purple'
  }
  if (['rejected', 'unidentified', 'failed'].includes(s)) return 'scan-badge scan-badge-red'
  return 'scan-badge scan-badge-slate'
}

export function ScannerPage() {
  const { snapshot, activeStoreId, notify } = useDashboard()
  const [tab, setTab] = useState<Tab>('overview')
  const [barcodeQuery, setBarcodeQuery] = useState('')
  const [labelItem, setLabelItem] = useState<PrintableLabelItem | null>(null)
  const [overview, setOverview] = useState<Overview | null>(null)
  const [pending, setPending] = useState<PendingItem[]>([])
  const [pendingTotal, setPendingTotal] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<PendingItem | null>(null)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [sectionTotal, setSectionTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notes, setNotes] = useState('')
  const [reportNotes, setReportNotes] = useState('')
  const [assistanceNotes, setAssistanceNotes] = useState('')
  const [medSearchQ, setMedSearchQ] = useState('')
  const [medMatches, setMedMatches] = useState<Array<{ id: string; canonicalName: string; genericName: string; strength: string; dosageForm: string }>>([])
  const [selectedMedId, setSelectedMedId] = useState('')
  const [scanImageSrc, setScanImageSrc] = useState<string | null>(null)
  const [scanImageLoading, setScanImageLoading] = useState(false)
  const [confirmDecision, setConfirmDecision] = useState<{
    action: string
    medicineId?: string
    title: string
    message: string
    danger?: boolean
  } | null>(null)
  const [edit, setEdit] = useState({
    nameHint: '',
    brandHint: '',
    genericHint: '',
    strengthHint: '',
    formHint: '',
    manufacturerHint: '',
    packSizeHint: '',
    barcode: '',
  })
  const [productForm, setProductForm] = useState({
    price: '',
    stock: '0',
    sku: '',
    unitLabel: '',
  })
  const [reports, setReports] = useState<Array<Record<string, unknown>>>([])
  const [assistance, setAssistance] = useState<Array<Record<string, unknown>>>([])
  const [uncertain, setUncertain] = useState<Array<Record<string, unknown>>>([])
  const [safetyOverview, setSafetyOverview] = useState<Record<string, number> | null>(null)
  const [monographs, setMonographs] = useState<Array<Record<string, unknown>>>([])
  const [interactions, setInteractions] = useState<Array<Record<string, unknown>>>([])
  const [safetyAudit, setSafetyAudit] = useState<Array<Record<string, unknown>>>([])
  const [interactionForm, setInteractionForm] = useState({
    ingredientA: '',
    ingredientB: '',
    severity: 'moderate',
    summary: '',
    concern: '',
    nextStep: 'Talk to a pharmacist before combining these medicines.',
    sourceName: '',
    sourceReference: '',
  })
  const [monoForm, setMonoForm] = useState({
    medicineId: '',
    genericName: '',
    brandNames: '',
    activeIngredients: '',
    indications: '',
    commonSideEffects: '',
    seriousWarnings: '',
    precautions: '',
    sourceName: '',
    sourceReference: '',
    reviewNotes: '',
  })

  const selected = useMemo(
    () => detail || pending.find((item) => item.id === selectedId) || null,
    [detail, pending, selectedId],
  )

  const loadOverview = useCallback(() => {
    return apiFetch('/admin/pending-medicines/overview') as Promise<Overview>
  }, [])

  const loadPending = useCallback(
    (opts?: { duplicatesOnly?: boolean }) => {
      const params = new URLSearchParams()
      params.set('page', String(page))
      params.set('limit', '20')
      if (q.trim()) params.set('q', q.trim())
      if (status && !opts?.duplicatesOnly) params.set('status', status)
      if (opts?.duplicatesOnly) params.set('duplicatesOnly', '1')
      return apiFetch(`/admin/pending-medicines?${params}`) as Promise<{
        total: number
        items: PendingItem[]
      }>
    },
    [page, q, status],
  )

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      if (tab === 'overview') {
        setOverview(await loadOverview())
      } else if (tab === 'pending' || tab === 'duplicates') {
        const payload = await loadPending({ duplicatesOnly: tab === 'duplicates' })
        setPending(payload.items)
        setPendingTotal(payload.total)
        setSectionTotal(payload.total)
      } else if (tab === 'uncertain') {
        const params = new URLSearchParams({ page: String(page), limit: '20' })
        if (q.trim()) params.set('q', q.trim())
        if (status) params.set('status', status)
        const payload = (await apiFetch(`/admin/pending-medicines/uncertain-scans?${params}`)) as {
          total?: number
          items: Array<Record<string, unknown>>
        }
        setUncertain(payload.items)
        setSectionTotal(payload.total ?? payload.items.length)
      } else if (tab === 'reports') {
        const params = new URLSearchParams({ page: String(page), limit: '20' })
        if (q.trim()) params.set('q', q.trim())
        if (status) params.set('status', status)
        const payload = (await apiFetch(`/admin/medicine-reports?${params}`)) as {
          total?: number
          items: Array<Record<string, unknown>>
        }
        setReports(payload.items)
        setSectionTotal(payload.total ?? payload.items.length)
      } else if (tab === 'assistance') {
        const params = new URLSearchParams({ page: String(page), limit: '20' })
        if (q.trim()) params.set('q', q.trim())
        if (status) params.set('status', status)
        const payload = (await apiFetch(`/admin/scanner-assistance?${params}`)) as {
          total?: number
          items: Array<Record<string, unknown>>
        }
        setAssistance(payload.items)
        setSectionTotal(payload.total ?? payload.items.length)
      } else if (tab === 'monographs') {
        const [overviewPayload, listPayload] = await Promise.all([
          apiFetch('/admin/safety/overview') as Promise<{ stats: Record<string, number> }>,
          apiFetch('/admin/safety/monographs?limit=40') as Promise<{
            items: Array<Record<string, unknown>>
          }>,
        ])
        setSafetyOverview(overviewPayload.stats)
        setMonographs(listPayload.items)
      } else if (tab === 'interactions') {
        const payload = (await apiFetch('/admin/safety/interactions?limit=40')) as {
          items: Array<Record<string, unknown>>
        }
        setInteractions(payload.items)
      } else if (tab === 'safety-audit') {
        const payload = (await apiFetch('/admin/safety/audit?limit=50')) as {
          items: Array<Record<string, unknown>>
        }
        setSafetyAudit(payload.items)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load scanner data')
    } finally {
      setLoading(false)
    }
  }, [tab, page, q, status, loadOverview, loadPending])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    if (!selectedId) {
      setDetail(null)
      return
    }
    void apiFetch(`/admin/pending-medicines/${encodeURIComponent(selectedId)}`)
      .then((payload) => {
        const item = (payload as { item: PendingItem }).item
        setDetail(item)
        setEdit({
          nameHint: item.nameHint || '',
          brandHint: item.brandHint || '',
          genericHint: item.genericHint || '',
          strengthHint: item.strengthHint || '',
          formHint: item.formHint || '',
          manufacturerHint: item.manufacturerHint || '',
          packSizeHint: item.packSizeHint || '',
          barcode: item.barcode || '',
        })
        setProductForm({
          price: '',
          stock: '0',
          sku: '',
          unitLabel: item.packSizeHint || '',
        })
      })
      .catch((err: unknown) => notify(err instanceof Error ? err.message : 'Could not open record'))
  }, [selectedId, notify])

  async function decide(action: string, medicineId?: string) {
    if (!selectedId) return
    try {
      await apiFetch(`/admin/pending-medicines/${encodeURIComponent(selectedId)}/decision`, {
        method: 'POST',
        body: JSON.stringify({ action, notes: notes.trim() || undefined, medicineId }),
      })
      notify(`Decision saved: ${action.replace(/_/g, ' ')}`)
      setNotes('')
      setSelectedId(null)
      await refresh()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Decision failed')
    }
  }

  async function saveEdits() {
    if (!selectedId) return
    try {
      const updatedPayload = (await apiFetch(`/admin/pending-medicines/${encodeURIComponent(selectedId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...edit,
          barcode: edit.barcode.trim() || null,
          reviewNotes: notes.trim() || undefined,
        }),
      })) as { item?: PendingItem }
      if (updatedPayload.item) {
        setDetail((prev) => (prev ? { ...prev, ...updatedPayload.item } : updatedPayload.item ?? null))
      }
      notify('Pending medicine updated')
      await refresh()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save')
    }
  }

  async function searchMedicines() {
    try {
      const params = new URLSearchParams({ limit: '20' })
      if (medSearchQ.trim()) params.set('q', medSearchQ.trim())
      const payload = (await apiFetch(`/admin/pending-medicines/medicines?${params}`)) as {
        items: Array<{ id: string; canonicalName: string; genericName: string; strength: string; dosageForm: string }>
      }
      setMedMatches(payload.items)
      if (payload.items[0]) setSelectedMedId(payload.items[0].id)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not search medicines')
    }
  }

  const loadScanImage = useCallback(async (id: string) => {
    try {
      setScanImageLoading(true)
      setScanImageSrc(null)
      const token = window.localStorage.getItem('hera_admin_token') || ''
      const base =
        (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
        (import.meta.env.VITE_API_URL as string | undefined) ||
        'http://localhost:4000'
      const res = await fetch(`${base.replace(/\/$/, '')}/admin/pending-medicines/${encodeURIComponent(id)}/image`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      if (!res.ok) throw new Error('No image available')
      const blob = await res.blob()
      setScanImageSrc(URL.createObjectURL(blob))
    } catch {
      setScanImageSrc(null)
    } finally {
      setScanImageLoading(false)
    }
  }, [])

  useEffect(() => {
    if (detail?.id && detail.imageUrl) {
      void loadScanImage(detail.id)
    } else {
      setScanImageSrc(null)
    }
  }, [detail?.id, detail?.imageUrl, loadScanImage])

  async function registerProduct() {
    if (!selectedId) return
    if (!activeStoreId) {
      notify('Select a store workspace before registering a sellable product')
      return
    }
    const price = Number(productForm.price)
    const stock = Number(productForm.stock)
    if (!Number.isFinite(price) || price < 0) {
      notify('Enter a valid price')
      return
    }
    try {
      const result = (await apiFetch(
        `/admin/pending-medicines/${encodeURIComponent(selectedId)}/register-product`,
        {
          method: 'POST',
          body: JSON.stringify({
            storeId: activeStoreId,
            price,
            stock: Number.isFinite(stock) ? stock : 0,
            sku: productForm.sku.trim() || undefined,
            unitLabel: productForm.unitLabel.trim() || undefined,
            name: edit.nameHint || undefined,
            brand: edit.brandHint || undefined,
            genericName: edit.genericHint || undefined,
            strength: edit.strengthHint || undefined,
            barcode: edit.barcode || undefined,
          }),
        },
      )) as { productId: string }
      notify(`Sellable product registered (${result.productId}). Approval alone never creates stock.`)
      await refresh()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Product registration failed')
    }
  }

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Scanner Operations</h1>
          <p className="sub">
            Verify pending medicines, resolve potential duplicates, handle customer reports &amp;
            assistance, and manage clinical safety records.
          </p>
        </div>
        <button type="button" className="ghost-btn" onClick={() => void refresh()}>
          Refresh
        </button>
      </header>

      <div className="scan-nav-groups">
        {TAB_GROUPS.map((group) => (
          <div key={group.group} className="scan-nav-group">
            <span className="scan-nav-label">{group.group}</span>
            {group.items.map((item) => (
              <button
                key={item.id}
                type="button"
                className={tab === item.id ? 'chip on' : 'chip'}
                onClick={() => {
                  setTab(item.id)
                  setSelectedId(null)
                  setPage(1)
                  setStatus('')
                  setNotes('')
                  setScanImageSrc(null)
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        ))}
      </div>

      {error ? <p className="sub mt">{error}</p> : null}
      {loading ? <p className="sub mt">Loading…</p> : null}

      {tab === 'overview' && overview ? (
        <div className="scan-metric-groups">
          <section className="scan-metric-section">
            <h3>Verification Queue</h3>
            <div className="metric-grid">
              {[
                {
                  label: 'Pending medicines',
                  value: overview.stats.pendingMedicines,
                  desc: 'New scans awaiting pharmacist identity review',
                  targetTab: 'pending' as Tab,
                  targetStatus: 'pending',
                },
                {
                  label: 'Uncertain scans',
                  value: overview.stats.uncertainMatches,
                  desc: 'Possible or low-confidence matches needing review',
                  targetTab: 'uncertain' as Tab,
                  targetStatus: '',
                },
                {
                  label: 'Duplicate reviews',
                  value: overview.stats.duplicateReviews,
                  desc: 'Potential duplicates to merge or mark separate',
                  targetTab: 'duplicates' as Tab,
                  targetStatus: '',
                },
              ].map((card) => (
                <button
                  key={card.label}
                  type="button"
                  className="metric-card scan-metric-card"
                  onClick={() => {
                    setTab(card.targetTab)
                    setStatus(card.targetStatus)
                    setPage(1)
                  }}
                >
                  <small>{card.label}</small>
                  <div className="metric-value">{card.value}</div>
                  <span className="scan-metric-desc">{card.desc}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="scan-metric-section">
            <h3>Catalog Outcomes</h3>
            <div className="metric-grid">
              {[
                {
                  label: 'Verified medicines',
                  value: overview.stats.verifiedMedicines,
                  desc: 'Approved or linked canonical records',
                  targetStatus: 'approved',
                },
                {
                  label: 'Needs info',
                  value: overview.stats.needsInformation,
                  desc: 'Waiting on clearer packaging or details',
                  targetStatus: 'needs_information',
                },
                {
                  label: 'Rejected',
                  value: overview.stats.rejectedMedicines,
                  desc: 'Declined or invalid submissions',
                  targetStatus: 'rejected',
                },
              ].map((card) => (
                <button
                  key={card.label}
                  type="button"
                  className="metric-card scan-metric-card"
                  onClick={() => {
                    setTab('pending')
                    setStatus(card.targetStatus)
                    setPage(1)
                  }}
                >
                  <small>{card.label}</small>
                  <div className="metric-value">{card.value}</div>
                  <span className="scan-metric-desc">{card.desc}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="scan-metric-section">
            <h3>Customer &amp; Safety Support</h3>
            <div className="metric-grid">
              {[
                {
                  label: 'Info reports',
                  value: overview.stats.incorrectInfoReports,
                  desc: 'Customer-flagged identity or price/stock issues',
                  targetTab: 'reports' as Tab,
                },
                {
                  label: 'Open assistance',
                  value: overview.stats.openAssistance,
                  desc: 'Customer scanner questions awaiting pharmacist reply',
                  targetTab: 'assistance' as Tab,
                },
              ].map((card) => (
                <button
                  key={card.label}
                  type="button"
                  className="metric-card scan-metric-card"
                  onClick={() => {
                    setTab(card.targetTab)
                    setStatus('')
                    setPage(1)
                  }}
                >
                  <small>{card.label}</small>
                  <div className="metric-value">{card.value}</div>
                  <span className="scan-metric-desc">{card.desc}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="panel">
            <h2>Recent scanner activity</h2>
            <div className="split-3">
              <div>
                <h3>Scans</h3>
                {overview.recentActivity.scans.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    className="list-row clickable-row"
                    onClick={() => {
                      setTab('uncertain')
                      setPage(1)
                    }}
                  >
                    <div className="scan-row-head">
                      <strong>{row.matchLabel || row.barcode || '—'}</strong>
                      <span className={statusBadgeClass(row.status)}>{row.status.replace(/_/g, ' ')}</span>
                    </div>
                    <span className="sub">
                      {row.method} · {new Date(row.createdAt).toLocaleDateString()}
                    </span>
                  </button>
                ))}
              </div>
              <div>
                <h3>Pending</h3>
                {overview.recentActivity.pending.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    className="list-row clickable-row"
                    onClick={() => {
                      setTab('pending')
                      setPage(1)
                      setSelectedId(row.id)
                    }}
                  >
                    <div className="scan-row-head">
                      <strong>{row.nameHint || row.barcode || row.id}</strong>
                      <span className={statusBadgeClass(row.status)}>{row.status.replace(/_/g, ' ')}</span>
                    </div>
                    <span className="sub">{new Date(row.createdAt).toLocaleDateString()}</span>
                  </button>
                ))}
              </div>
              <div>
                <h3>Reports</h3>
                {overview.recentActivity.reports.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    className="list-row clickable-row"
                    onClick={() => {
                      setTab('reports')
                      setPage(1)
                    }}
                  >
                    <div className="scan-row-head">
                      <strong>{row.category.replace(/_/g, ' ')}</strong>
                      <span className={statusBadgeClass(row.status)}>{row.status.replace(/_/g, ' ')}</span>
                    </div>
                    <span className="sub">{new Date(row.createdAt).toLocaleDateString()}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {(tab === 'pending' || tab === 'duplicates') && (
        <section className="split-panel mt">
          <div className="panel">
            <div className="toolbar">
              <input
                value={q}
                onChange={(event) => setQ(event.target.value)}
                placeholder="Search name, barcode, generic, manufacturer"
              />
              {tab === 'pending' ? (
                <select value={status} onChange={(event) => setStatus(event.target.value)}>
                  <option value="">All statuses</option>
                  <option value="pending">Pending</option>
                  <option value="under_review">Under review</option>
                  <option value="needs_review">Needs review</option>
                  <option value="needs_information">Needs information</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="linked">Linked</option>
                </select>
              ) : null}
              <button type="button" onClick={() => void refresh()}>
                Apply
              </button>
            </div>
            <p className="sub">{pendingTotal} record(s)</p>
            <div className="list">
              {pending.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={selectedId === item.id ? 'list-row on' : 'list-row'}
                  onClick={() => setSelectedId(item.id)}
                >
                  <div className="scan-row-head">
                    <strong>{item.nameHint || item.barcode || 'Untitled pending'}</strong>
                    <span className={statusBadgeClass(item.status)}>
                      {item.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <span className="sub">
                    {[item.genericHint || '—', item.strengthHint || '—', item.barcode || null]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <span className="sub">
                    {new Date(item.createdAt).toLocaleString()}
                    {item.sourceRefs?.ai?.confidenceLevel
                      ? ` · AI: ${item.sourceRefs.ai.confidenceLevel} (${Math.round((item.sourceRefs.ai.confidenceScore ?? 0) * 100)}%)`
                      : ''}
                    {item.imageUrl ? ' · Has photo' : ''}
                  </span>
                </button>
              ))}
              {!pending.length && !loading ? <p className="empty">No pending medicines.</p> : null}
            </div>
            {pendingTotal > 20 ? (
              <div className="pager-row">
                <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  Previous
                </button>
                <span className="sub">
                  Page {page} of {Math.max(1, Math.ceil(pendingTotal / 20))}
                </span>
                <button
                  type="button"
                  disabled={page >= Math.ceil(pendingTotal / 20)}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            ) : null}
          </div>

          <div className="panel">
            {selected ? (
              <>
                <div className="scan-row-head">
                  <h2>{selected.nameHint || 'Pending medicine'}</h2>
                  <span className={statusBadgeClass(selected.status)}>
                    {selected.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="sub">
                  Submitted {new Date(selected.createdAt).toLocaleString()}
                  {selected.reviewedAt ? ` · Reviewed ${new Date(selected.reviewedAt).toLocaleString()}` : ''}
                </p>
                <div className="scan-info-banner">
                  AI identification never verifies a medicine. Pharmacist approval confirms canonical
                  identity only — store stock, price, and SKU are registered separately below.
                </div>

                {selected.imageUrl ? (
                  <div className="scan-detail-section">
                    <div className="scan-row-head">
                      <h3>Captured medicine image</h3>
                      <button type="button" className="ghost-btn" onClick={() => void loadScanImage(selected.id)}>
                        Reload image
                      </button>
                    </div>
                    {scanImageLoading ? (
                      <p className="sub mt">Loading captured scan image…</p>
                    ) : scanImageSrc ? (
                      <div className="mt">
                        <img
                          src={scanImageSrc}
                          alt="Captured medicine scan"
                          style={{ maxWidth: '100%', maxHeight: 260, borderRadius: 10, border: '1px solid var(--border, #d7e0e8)' }}
                        />
                      </div>
                    ) : (
                      <p className="sub mt">Image preview unavailable.</p>
                    )}
                  </div>
                ) : null}

                {selected.sourceRefs?.ai ? (
                  <div className="scan-detail-section">
                    <div className="scan-row-head">
                      <h3>AI Vision analysis ({selected.sourceRefs.ai.provider || 'gemini'})</h3>
                      <span className={statusBadgeClass(selected.sourceRefs.ai.confidenceLevel || selected.sourceRefs.ai.status || '')}>
                        {selected.sourceRefs.ai.confidenceLevel || selected.sourceRefs.ai.status || 'checked'}
                        {typeof selected.sourceRefs.ai.confidenceScore === 'number'
                          ? ` (${Math.round(selected.sourceRefs.ai.confidenceScore * 100)}%)`
                          : ''}
                      </span>
                    </div>
                    <p className="sub">
                      Status: <b>{selected.sourceRefs.ai.status || 'unknown'}</b>
                      {selected.sourceRefs.ai.model ? ` · Model: ${selected.sourceRefs.ai.model}` : ''}
                    </p>
                    {selected.sourceRefs.ai.expiryDate || selected.sourceRefs.ai.batchNumber ? (
                      <p className="sub">
                        {selected.sourceRefs.ai.expiryDate ? `Expiry: ${selected.sourceRefs.ai.expiryDate}` : ''}
                        {selected.sourceRefs.ai.expiryDate && selected.sourceRefs.ai.batchNumber ? ' · ' : ''}
                        {selected.sourceRefs.ai.batchNumber ? `Batch: ${selected.sourceRefs.ai.batchNumber}` : ''}
                      </p>
                    ) : null}
                    {selected.sourceRefs.ai.uncertainFields?.length ? (
                      <p className="sub">
                        Uncertain fields: {selected.sourceRefs.ai.uncertainFields.join(', ')}
                      </p>
                    ) : null}
                    {selected.sourceRefs.ai.uncertaintyReason ? (
                      <p className="sub">{selected.sourceRefs.ai.uncertaintyReason}</p>
                    ) : null}
                    {selected.sourceRefs.ai.errorMessage ? (
                      <p className="sub">{selected.sourceRefs.ai.errorMessage}</p>
                    ) : null}
                  </div>
                ) : null}

                <div className="scan-detail-section">
                  <h3>Extracted medicine details</h3>
                  <div className="form-grid">
                    {(
                      [
                        ['nameHint', 'Name'],
                        ['brandHint', 'Brand'],
                        ['genericHint', 'Generic'],
                        ['strengthHint', 'Strength'],
                        ['formHint', 'Form'],
                        ['manufacturerHint', 'Manufacturer'],
                        ['packSizeHint', 'Pack size'],
                        ['barcode', 'Barcode'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key}>
                        {label}
                        <input
                          value={edit[key]}
                          onChange={(event) => setEdit((prev) => ({ ...prev, [key]: event.target.value }))}
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div className="scan-detail-section">
                  <h3>OCR text &amp; missing fields</h3>
                  <pre className="ocr-box">{selected.ocrText || 'No OCR text stored.'}</pre>
                  <p className="sub mt">
                    Missing fields:{' '}
                    {Array.isArray(selected.missingFields)
                      ? selected.missingFields.join(', ') || '—'
                      : '—'}
                  </p>
                </div>

                {selected.uncertainDuplicateOf ? (
                  <div className="compare-box">
                    <h3>Uncertain duplicate candidate</h3>
                    <p>
                      Other: {selected.uncertainDuplicateOf.nameHint} ·{' '}
                      {selected.uncertainDuplicateOf.strengthHint} ·{' '}
                      {selected.uncertainDuplicateOf.packSizeHint}
                    </p>
                    <p>
                      Current: {selected.nameHint} · {selected.strengthHint} · {selected.packSizeHint}
                    </p>
                    <p className="sub">Different strengths/forms/packs must stay separate sellable products.</p>
                  </div>
                ) : null}

                <div className="compare-box">
                  <h3>Link / resolve to existing canonical medicine</h3>
                  <div className="toolbar">
                    <input
                      value={medSearchQ}
                      onChange={(event) => setMedSearchQ(event.target.value)}
                      placeholder="Search canonical medicines (name, generic, brand)"
                    />
                    <button type="button" onClick={() => void searchMedicines()}>
                      Search
                    </button>
                  </div>
                  {medMatches.length > 0 ? (
                    <div className="action-row">
                      <select value={selectedMedId} onChange={(event) => setSelectedMedId(event.target.value)}>
                        {medMatches.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.canonicalName} {m.strength ? `· ${m.strength}` : ''} {m.dosageForm ? `· ${m.dosageForm}` : ''}
                          </option>
                        ))}
                      </select>
                      <button type="button" onClick={() => void decide('link', selectedMedId)}>
                        Link to selected
                      </button>
                    </div>
                  ) : null}
                </div>

                <label>
                  Review notes / reason
                  <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} />
                </label>

                <div className="action-row">
                  <button type="button" onClick={() => void saveEdits()}>
                    Save edits
                  </button>
                  <button
                    type="button"
                    className="primary"
                    onClick={() =>
                      setConfirmDecision({
                        action: 'approve',
                        title: 'Verify & approve medicine identity',
                        message:
                          'Approving creates or updates the canonical medicine record. It does NOT add sellable store stock or pricing.',
                      })
                    }
                  >
                    Verify medicine
                  </button>
                  <button type="button" onClick={() => void decide('needs_information')}>
                    Request info
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() =>
                      setConfirmDecision({
                        action: 'reject',
                        title: 'Reject pending medicine',
                        message:
                          'Rejecting marks this submission as invalid/unusable and removes it from the active verification queue.',
                        danger: true,
                      })
                    }
                  >
                    Reject
                  </button>
                  {selected.uncertainDuplicateOfId ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void decide(
                            'confirm_duplicate',
                            selectedMedId ||
                              selected.linkedMedicineId ||
                              selected.uncertainDuplicateOf?.linkedMedicineId ||
                              undefined,
                          )
                        }
                      >
                        Confirm duplicate
                      </button>
                      <button type="button" onClick={() => void decide('mark_separate')}>
                        Mark separate
                      </button>
                    </>
                  ) : null}
                </div>

                {(selected.status === 'approved' || selected.status === 'linked') && (
                  <div className="register-box mt">
                    <h3>Register sellable product (explicit)</h3>
                    <p className="sub">
                      Uses store workspace {activeStoreId || '(none selected)'}. Enter real price/stock — no
                      defaults invented.
                    </p>

                <div className="form-grid">
                      <label>
                        Price
                        <input
                          value={productForm.price}
                          onChange={(event) =>
                            setProductForm((prev) => ({ ...prev, price: event.target.value }))
                          }
                        />
                      </label>
                      <label>
                        Stock
                        <input
                          value={productForm.stock}
                          onChange={(event) =>
                            setProductForm((prev) => ({ ...prev, stock: event.target.value }))
                          }
                        />
                      </label>
                      <label>
                        SKU
                        <input
                          value={productForm.sku}
                          onChange={(event) =>
                            setProductForm((prev) => ({ ...prev, sku: event.target.value }))
                          }
                        />
                      </label>
                      <label>
                        Pack / unit
                        <input
                          value={productForm.unitLabel}
                          onChange={(event) =>
                            setProductForm((prev) => ({ ...prev, unitLabel: event.target.value }))
                          }
                        />
                      </label>
                    </div>
                    <button type="button" className="primary" onClick={() => void registerProduct()}>
                      Register product
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p className="empty">Select a pending medicine to review.</p>
            )}
          </div>
        </section>
      )}

      {tab === 'uncertain' && (
        <section className="panel mt">
          <h2>Uncertain scan matches</h2>
          <div className="toolbar">
            <input
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Search uncertain scans (barcode, query, OCR)"
            />
            <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
              <option value="">All uncertain statuses</option>
              <option value="possible">Possible</option>
              <option value="pending_review">Pending review</option>
              <option value="unidentified">Unidentified</option>
            </select>
            <button type="button" onClick={() => { setPage(1); void refresh() }}>
              Apply
            </button>
          </div>
          {uncertain.map((row) => (
            <div key={String(row.id)} className="list-row static">
              <div className="scan-row-head">
                <strong>{String(row.matchLabel || row.barcode || row.queryText || 'Uncertain scan')}</strong>
                <span className={statusBadgeClass(String(row.status))}>
                  {String(row.status).replace(/_/g, ' ')}
                </span>
              </div>
              <span className="sub">
                {String(row.method)} · {String(row.barcode || row.queryText || '—')} ·{' '}
                {row.createdAt ? new Date(String(row.createdAt)).toLocaleString() : ''}
              </span>
              {row.pendingMedicineId ? (
                <div className="action-row">
                  <button type="button" className="primary" onClick={() => {
                    setTab('pending')
                    setPage(1)
                    setSelectedId(String((row as { pendingMedicineId?: string }).pendingMedicineId))
                  }}>
                    Open pending record
                  </button>
                </div>
              ) : null}
            </div>
          ))}
          {!uncertain.length && !loading ? <p className="empty">No uncertain scans.</p> : null}
          {sectionTotal > 20 ? (
            <div className="pager-row">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
              <span className="sub">Page {page} of {Math.max(1, Math.ceil(sectionTotal / 20))}</span>
              <button type="button" disabled={page >= Math.ceil(sectionTotal / 20)} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          ) : null}
        </section>
      )}

      {tab === 'reports' && (
        <section className="panel mt">
          <h2>Incorrect information reports</h2>
          <div className="toolbar">
            <input
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Search reports (category, details, medicine)"
            />
            <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="investigating">Investigating</option>
              <option value="needs_information">Needs information</option>
              <option value="resolved">Resolved</option>
              <option value="rejected">Rejected</option>
            </select>
            <button type="button" onClick={() => { setPage(1); void refresh() }}>
              Apply
            </button>
          </div>
          <label>
            Resolution / review notes
            <textarea
              value={reportNotes}
              onChange={(event) => setReportNotes(event.target.value)}
              rows={2}
              placeholder="Optional notes attached to the report decision"
            />
          </label>
          <div className="mt">
            {reports.map((row) => (
              <div key={String(row.id)} className="list-row static">
                <div className="scan-row-head">
                  <strong>{String(row.category).replace(/_/g, ' ')}</strong>
                  <span className={statusBadgeClass(String(row.status))}>
                    {String(row.status).replace(/_/g, ' ')}
                  </span>
                </div>
                <span className="sub">{String(row.description || '')}</span>
                <div className="action-row">
                  {(['investigate', 'resolve', 'reject', 'needs_information'] as const).map((action) => (
                    <button
                      key={action}
                      type="button"
                      className={action === 'resolve' ? 'primary' : action === 'reject' ? 'danger' : undefined}
                      onClick={() => {
                        void apiFetch(`/admin/medicine-reports/${encodeURIComponent(String(row.id))}/decision`, {
                          method: 'POST',
                          body: JSON.stringify({ action, notes: reportNotes.trim() || undefined }),
                        })
                          .then(() => {
                            notify(`Report ${action}`)
                            setReportNotes('')
                            return refresh()
                          })
                          .catch((err: unknown) =>
                            notify(err instanceof Error ? err.message : 'Report update failed'),
                          )
                      }}
                    >
                      {action.replace(/_/g, ' ')}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {!reports.length && !loading ? <p className="empty">No reports.</p> : null}
          {sectionTotal > 20 ? (
            <div className="pager-row">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
              <span className="sub">Page {page} of {Math.max(1, Math.ceil(sectionTotal / 20))}</span>
              <button type="button" disabled={page >= Math.ceil(sectionTotal / 20)} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          ) : null}
        </section>
      )}

      {tab === 'assistance' && (
        <section className="panel mt">
          <h2>Scanner pharmacist assistance</h2>
          <p className="sub">Uses existing customer↔pharmacist messaging threads with scanner context.</p>
          <div className="toolbar">
            <input
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Search assistance requests"
            />
            <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="assigned">Assigned</option>
              <option value="in_progress">In progress</option>
              <option value="waiting_customer">Waiting customer</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
            <button type="button" onClick={() => { setPage(1); void refresh() }}>
              Apply
            </button>
          </div>
          <label>
            Pharmacist note
            <textarea
              value={assistanceNotes}
              onChange={(event) => setAssistanceNotes(event.target.value)}
              rows={2}
              placeholder="Optional note recorded with status update"
            />
          </label>
          <div className="mt">
            {assistance.map((row) => (
              <div key={String(row.id)} className="list-row static">
                <strong>
                  {String(row.status)} · {String(row.question || '').slice(0, 120)}
                </strong>
                <span className="sub">{String(row.context || '')}</span>
                <div className="action-row">
                  {row.threadId ? (
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        window.location.hash = '#messages'
                      }}
                    >
                      Open message thread
                    </button>
                  ) : null}
                  {(['assigned', 'in_progress', 'waiting_customer', 'resolved', 'closed'] as const).map(
                    (nextStatus) => (
                      <button
                        key={nextStatus}
                        type="button"
                        onClick={() => {
                          void apiFetch(
                            `/admin/scanner-assistance/${encodeURIComponent(String(row.id))}/status`,
                            {
                              method: 'POST',
                              body: JSON.stringify({
                                status: nextStatus,
                                assignToSelf: nextStatus === 'assigned',
                                notes: assistanceNotes.trim() || undefined,
                              }),
                            },
                          )
                            .then(() => {
                              notify(`Assistance → ${nextStatus}`)
                              setAssistanceNotes('')
                              return refresh()
                            })
                            .catch((err: unknown) =>
                              notify(err instanceof Error ? err.message : 'Update failed'),
                            )
                        }}
                      >
                        {nextStatus.replace(/_/g, ' ')}
                      </button>
                    ),
                  )}
                </div>
              </div>
            ))}
          </div>
          {!assistance.length && !loading ? <p className="empty">No assistance requests.</p> : null}
          {sectionTotal > 20 ? (
            <div className="pager-row">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
              <span className="sub">Page {page} of {Math.max(1, Math.ceil(sectionTotal / 20))}</span>
              <button type="button" disabled={page >= Math.ceil(sectionTotal / 20)} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          ) : null}
        </section>
      )}

      {tab === 'monographs' && (
        <section className="split-panel mt">
          <div className="panel">
            <h2>Medicine information verification</h2>
            {safetyOverview ? (
              <p className="sub">
                Monographs {safetyOverview.monographsVerified}/{safetyOverview.monographsTotal} verified ·{' '}
                {safetyOverview.monographsUnverified} unverified/incomplete · allergies{' '}
                {safetyOverview.allergyCount} · active meds {safetyOverview.medicationCount}
              </p>
            ) : null}
            <div className="list">
              {monographs.map((row) => (
                <button
                  key={String(row.id)}
                  type="button"
                  className="list-row"
                  onClick={() => {
                    const medicine = row.medicine as { id?: string; canonicalName?: string } | undefined
                    setMonoForm({
                      medicineId: String(row.medicineId || medicine?.id || ''),
                      genericName: String(row.genericName || ''),
                      brandNames: String(row.brandNames || ''),
                      activeIngredients: String(row.activeIngredients || ''),
                      indications: String(row.indications || ''),
                      commonSideEffects: String(row.commonSideEffects || ''),
                      seriousWarnings: String(row.seriousWarnings || ''),
                      precautions: String(row.precautions || ''),
                      sourceName: String(row.sourceName || ''),
                      sourceReference: String(row.sourceReference || ''),
                      reviewNotes: String(row.reviewNotes || ''),
                    })
                  }}
                >
                  <strong>
                    {String((row.medicine as { canonicalName?: string } | undefined)?.canonicalName || row.genericName || row.id)}
                  </strong>
                  <span className="sub">
                    {String(row.verificationStatus)} · {String(row.sourceName || 'no source')}
                  </span>
                </button>
              ))}
              {!monographs.length && !loading ? <p className="empty">No monograph records yet.</p> : null}
            </div>
          </div>
          <div className="panel">
            <h2>Edit / verify monograph</h2>
            <p className="sub">Linked to Medicine identity. Never invent medical facts. Source required to verify.</p>
            <div className="form-grid">
              {(
                [
                  ['medicineId', 'Medicine ID'],
                  ['genericName', 'Generic name'],
                  ['brandNames', 'Brand names'],
                  ['activeIngredients', 'Active ingredients'],
                  ['indications', 'Uses / indications'],
                  ['commonSideEffects', 'Common side effects'],
                  ['seriousWarnings', 'Serious warnings'],
                  ['precautions', 'Precautions'],
                  ['sourceName', 'Source name'],
                  ['sourceReference', 'Source reference'],
                  ['reviewNotes', 'Review notes'],
                ] as const
              ).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    value={monoForm[key]}
                    onChange={(event) => setMonoForm((prev) => ({ ...prev, [key]: event.target.value }))}
                  />
                </label>
              ))}
            </div>
            <div className="action-row">
              {(['unverified', 'verified', 'rejected', 'incomplete'] as const).map((nextStatus) => (
                <button
                  key={nextStatus}
                  type="button"
                  className={nextStatus === 'verified' ? 'primary' : undefined}
                  onClick={() => {
                    if (!monoForm.medicineId.trim()) {
                      notify('Medicine ID is required')
                      return
                    }
                    void apiFetch(`/admin/safety/monographs/${encodeURIComponent(monoForm.medicineId.trim())}`, {
                      method: 'PUT',
                      body: JSON.stringify({ ...monoForm, verificationStatus: nextStatus }),
                    })
                      .then(() => {
                        notify(`Monograph → ${nextStatus}`)
                        return refresh()
                      })
                      .catch((err: unknown) =>
                        notify(err instanceof Error ? err.message : 'Monograph update failed'),
                      )
                  }}
                >
                  Save as {nextStatus}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {tab === 'interactions' && (
        <section className="split-panel mt">
          <div className="panel">
            <h2>Verified interaction records</h2>
            <p className="sub">Only pharmacist/Admin-verified pairs are used in customer checks.</p>
            {interactions.map((row) => (
              <div key={String(row.id)} className="list-row static">
                <strong>
                  {String(row.ingredientA)} ↔ {String(row.ingredientB)} · {String(row.severity)}
                </strong>
                <span className="sub">
                  {String(row.verificationStatus)} · {String(row.summary)}
                </span>
                <div className="action-row">
                  {(['verify', 'reject', 'unverify'] as const).map((action) => (
                    <button
                      key={action}
                      type="button"
                      onClick={() => {
                        void apiFetch(`/admin/safety/interactions/${encodeURIComponent(String(row.id))}/decision`, {
                          method: 'POST',
                          body: JSON.stringify({ action, notes: notes.trim() || undefined }),
                        })
                          .then(() => {
                            notify(`Interaction ${action}`)
                            return refresh()
                          })
                          .catch((err: unknown) =>
                            notify(err instanceof Error ? err.message : 'Decision failed'),
                          )
                      }}
                    >
                      {action}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {!interactions.length && !loading ? <p className="empty">No interaction records yet.</p> : null}
          </div>
          <div className="panel">
            <h2>Add / update interaction</h2>
            <div className="form-grid">
              {(
                [
                  ['ingredientA', 'Ingredient A'],
                  ['ingredientB', 'Ingredient B'],
                  ['summary', 'Summary'],
                  ['concern', 'Potential concern'],
                  ['nextStep', 'Recommended next step'],
                  ['sourceName', 'Source name'],
                  ['sourceReference', 'Source reference'],
                ] as const
              ).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    value={interactionForm[key]}
                    onChange={(event) =>
                      setInteractionForm((prev) => ({ ...prev, [key]: event.target.value }))
                    }
                  />
                </label>
              ))}
              <label>
                Severity
                <select
                  value={interactionForm.severity}
                  onChange={(event) =>
                    setInteractionForm((prev) => ({ ...prev, severity: event.target.value }))
                  }
                >
                  <option value="minor">Minor</option>
                  <option value="moderate">Moderate</option>
                  <option value="major">Major</option>
                  <option value="contraindicated">Contraindicated</option>
                  <option value="unknown">Unknown</option>
                </select>
              </label>
            </div>
            <button
              type="button"
              className="primary"
              onClick={() => {
                void apiFetch('/admin/safety/interactions', {
                  method: 'POST',
                  body: JSON.stringify({ ...interactionForm, verify: true }),
                })
                  .then(() => {
                    notify('Interaction saved as verified')
                    setInteractionForm((prev) => ({
                      ...prev,
                      ingredientA: '',
                      ingredientB: '',
                      summary: '',
                      concern: '',
                      sourceName: '',
                      sourceReference: '',
                    }))
                    return refresh()
                  })
                  .catch((err: unknown) =>
                    notify(err instanceof Error ? err.message : 'Could not save interaction'),
                  )
              }}
            >
              Save verified interaction
            </button>
          </div>
        </section>
      )}

      {tab === 'safety-audit' && (
        <section className="panel mt">
          <h2>Safety audit history</h2>
          <p className="sub">Allergy profile changes and Admin safety verification events.</p>
          {safetyAudit.map((row) => (
            <div key={String(row.id)} className="list-row static">
              <strong>{String(row.action)}</strong>
              <span className="sub">
                {String((row.actor as { name?: string } | undefined)?.name || '—')} ·{' '}
                {String(row.detail || '')} ·{' '}
                {row.createdAt ? new Date(String(row.createdAt)).toLocaleString() : ''}
              </span>
            </div>
          ))}
          {!safetyAudit.length && !loading ? <p className="empty">No safety audit events.</p> : null}
        </section>
      )}

      {tab === 'barcode' ? (
        <section className="card mt">
          <div className="block-head" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2>Barcode &amp; SKU Lookup + Printable Labels</h2>
              <p className="sub">
                Scan with camera or USB/Bluetooth barcode gun, verify catalog match, and print pharmacy barcode labels.
              </p>
            </div>
            <CameraScanButton
              label="Camera scan"
              onDetected={(code) => setBarcodeQuery(code)}
            />
          </div>
          <div className="toolbar mt">
            <ScanBarcode size={16} />
            <input
              value={barcodeQuery}
              onChange={(e) => setBarcodeQuery(e.target.value)}
              placeholder="Scan barcode, SKU, or medicine name…"
              aria-label="Barcode or SKU lookup"
            />
          </div>
          {(() => {
            const term = barcodeQuery.trim().toLowerCase()
            const rows = (snapshot?.medicines ?? [])
              .filter((m) => !activeStoreId || m.storeId === activeStoreId)
              .filter((m) =>
                !term ||
                `${m.barcode ?? ''} ${m.sku} ${m.name} ${m.brand}`.toLowerCase().includes(term),
              )
              .slice(0, 24)
            if (rows.length === 0) {
              return <div className="empty mt">No matching medicine records for &ldquo;{barcodeQuery}&rdquo;.</div>
            }
            return (
              <div className="table-wrap table-static mt">
                <table>
                  <thead>
                    <tr>
                      <th>Medicine</th>
                      <th>Barcode</th>
                      <th>SKU</th>
                      <th>Stock</th>
                      <th>Price</th>
                      <th>Label</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((m) => (
                      <tr key={m.id}>
                        <td>
                          <strong>{m.name}</strong>
                          <div className="sub">{m.brand} · Batch {m.batch}</div>
                        </td>
                        <td>{m.barcode || '—'}</td>
                        <td>{m.sku}</td>
                        <td>{m.stock}</td>
                        <td>{money(m.price)}</td>
                        <td>
                          <button
                            type="button"
                            className="btn-soft"
                            onClick={() =>
                              setLabelItem({
                                name: m.name,
                                sku: m.sku,
                                barcode: m.barcode,
                                price: m.price,
                                batch: m.batch,
                                expiry: m.expiry,
                              })
                            }
                          >
                            <Printer size={13} /> Print label
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          })()}
        </section>
      ) : null}

      <BarcodeLabelModal item={labelItem} onClose={() => setLabelItem(null)} />

      {confirmDecision ? (
        <div className="scan-confirm-overlay" role="dialog" aria-modal="true">
          <div className="scan-confirm-modal">
            <h3>{confirmDecision.title}</h3>
            <p className="sub mt">{confirmDecision.message}</p>
            <div className="action-row mt">
              <button type="button" onClick={() => setConfirmDecision(null)}>
                Cancel
              </button>
              <button
                type="button"
                className={confirmDecision.danger ? 'danger' : 'primary'}
                onClick={() => {
                  const target = confirmDecision
                  setConfirmDecision(null)
                  void decide(target.action, target.medicineId)
                }}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
