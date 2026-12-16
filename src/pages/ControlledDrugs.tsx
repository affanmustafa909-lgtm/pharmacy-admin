import { useCallback, useEffect, useMemo, useState } from 'react'
import { ClipboardList, FileText, Plus, ScanLine, ShieldCheck } from 'lucide-react'
import { Modal } from '../components/Modal'
import { useDashboard } from '../context/DashboardContext'
import { formatExpiry } from '../lib/expiry-Status'
import { formatWhen, money } from '../lib/format'
import { apiFetch } from '../services/http'

interface ControlledRegisterRow {
  id: string
  source: 'register' | 'order'
  storeId: string
  storeCode: string
  storeName: string
  medicineName: string
  sku: string
  batchNumber: string
  quantity: number
  patientName: string
  patientIdRef: string
  prescriberName: string
  prescriptionRef: string
  recordedBy: string
  notes: string
  occurredAt: string
}

export function ControlledDrugsPage() {
  const { snapshot, activeStoreId, go, notify } = useDashboard()
  const [tab, setTab] = useState<'catalog' | 'register'>('catalog')
  const [q, setQ] = useState('')
  const [registerRows, setRegisterRows] = useState<ControlledRegisterRow[]>([])
  const [loadingRegister, setLoadingRegister] = useState(false)

  const stores = snapshot?.pharmacies ?? []
  const effectiveStoreId = activeStoreId || stores[0]?.id || ''

  const rxMeds = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (snapshot?.medicines ?? [])
      .filter((m) => m.rxRequired && (!activeStoreId || m.storeId === activeStoreId))
      .filter((m) => !term || `${m.name} ${m.brand} ${m.genericName ?? ''} ${m.sku}`.toLowerCase().includes(term))
  }, [snapshot?.medicines, activeStoreId, q])

  const loadRegister = useCallback(async () => {
    setLoadingRegister(true)
    try {
      const params = new URLSearchParams()
      if (activeStoreId) params.set('storeId', activeStoreId)
      const res = (await apiFetch(`/admin/erp/controlled-register?${params.toString()}`)) as {
        items: ControlledRegisterRow[]
      }
      setRegisterRows(res.items ?? [])
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load controlled register')
    } finally {
      setLoadingRegister(false)
    }
  }, [activeStoreId, notify])

  useEffect(() => {
    if (tab === 'register') void loadRegister()
  }, [loadRegister, tab])

  const [logOpen, setLogOpen] = useState(false)
  const [productId, setProductId] = useState('')
  const [patientName, setPatientName] = useState('')
  const [patientIdRef, setPatientIdRef] = useState('')
  const [prescriberName, setPrescriberName] = useState('')
  const [prescriptionRef, setPrescriptionRef] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [batchNumber, setBatchNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  const pendingRxCount = snapshot?.dashboardCounts?.pendingRx ?? 0

  async function submitRegister() {
    const chosenId = productId || rxMeds[0]?.id || ''
    const med = rxMeds.find((m) => m.id === chosenId)
    const storeId = med?.storeId || effectiveStoreId
    if (!storeId || !chosenId) return notify('Select a prescription medicine first')
    if (!patientName.trim() || !prescriberName.trim() || !prescriptionRef.trim()) {
      return notify('Patient name, prescriber, and prescription reference are required')
    }
    setSaving(true)
    try {
      await apiFetch('/admin/erp/controlled-register', {
        method: 'POST',
        body: JSON.stringify({
          storeId,
          productId: chosenId,
          patientName: patientName.trim(),
          patientIdRef: patientIdRef.trim(),
          prescriberName: prescriberName.trim(),
          prescriptionRef: prescriptionRef.trim(),
          quantity: Number(quantity) || 1,
          batchNumber: batchNumber.trim() || med?.batch || '',
          notes: notes.trim(),
        }),
      })
      notify('Controlled dispensing entry recorded')
      setLogOpen(false)
      setPatientName('')
      setPatientIdRef('')
      setPrescriberName('')
      setPrescriptionRef('')
      setQuantity('1')
      setBatchNumber('')
      setNotes('')
      setTab('register')
      await loadRegister()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save register entry')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="erp-stack">
      <div className="erp-page-head">
        <div>
          <h1 className="erp-h1">Controlled &amp; Rx Medicines</h1>
          <p className="erp-sub">
            Prescription-required catalog items and controlled-drug dispensing register.
          </p>
        </div>
        <div className="erp-topbar-right">
          <button type="button" className="erp-pill-btn" onClick={() => go('prescriptions')}>
            <FileText size={13} /> Prescriptions ({pendingRxCount} pending)
          </button>
          <button type="button" className="erp-pill-btn" onClick={() => go('scanner')}>
            <ScanLine size={13} /> Open Scanner Verification
          </button>
          <button type="button" className="btn-dark" onClick={() => setLogOpen(true)} disabled={!rxMeds.length}>
            <Plus size={14} /> Log Dispensing
          </button>
        </div>
      </div>

      <div className="hub-tabs" role="tablist" aria-label="Controlled drug sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'catalog'}
          className={tab === 'catalog' ? 'hub-tab is-on' : 'hub-tab'}
          onClick={() => setTab('catalog')}
        >
          <ShieldCheck size={14} /> Controlled / Rx Catalog ({rxMeds.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'register'}
          className={tab === 'register' ? 'hub-tab is-on' : 'hub-tab'}
          onClick={() => setTab('register')}
        >
          <ClipboardList size={14} /> Dispensing Register ({registerRows.length})
        </button>
      </div>

      {tab === 'catalog' ? (
        <div className="card">
          <div className="toolbar">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Rx / controlled medicines..." />
          </div>
          {!rxMeds.length ? (
            <div className="empty mt">No prescription-required medicines found in this branch.</div>
          ) : (
            <div className="table-wrap mt">
              <table>
                <thead>
                  <tr>
                    <th>Medicine</th>
                    <th>Generic / Brand</th>
                    <th>SKU</th>
                    <th>Branch</th>
                    <th>Stock</th>
                    <th>Price</th>
                    <th>Expiry</th>
                    <th>Control</th>
                  </tr>
                </thead>
                <tbody>
                  {rxMeds.map((m) => (
                    <tr key={m.id}>
                      <td><strong>{m.name}</strong></td>
                      <td>{m.genericName || m.brand || '—'}</td>
                      <td>{m.sku}</td>
                      <td>{m.storeName ?? '—'}</td>
                      <td>{m.stock}</td>
                      <td>{money(m.price)}</td>
                      <td>{formatExpiry(m.expiry)}</td>
                      <td>
                        <span className="tag on">
                          <ShieldCheck size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />
                          Rx Required
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          <div className="block-head">
            <div>
              <h2>Controlled Dispensing Register</h2>
              <p className="sub">Audit-logged manual register entries and dispensed Rx orders.</p>
            </div>
            <button type="button" className="btn-soft" onClick={() => void loadRegister()} disabled={loadingRegister}>
              {loadingRegister ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          {loadingRegister ? (
            <div className="empty mt">Loading register…</div>
          ) : !registerRows.length ? (
            <div className="empty mt">No controlled-drug dispensing entries recorded yet.</div>
          ) : (
            <div className="table-wrap mt">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Medicine</th>
                    <th>Qty / Batch</th>
                    <th>Patient</th>
                    <th>Prescriber / Rx Ref</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {registerRows.map((r) => (
                    <tr key={`${r.source}-${r.id}`}>
                      <td>{formatWhen(r.occurredAt)}</td>
                      <td><strong>{r.medicineName}</strong><div className="sub">{r.sku} · {r.storeCode}</div></td>
                      <td>{r.quantity} · {r.batchNumber || '—'}</td>
                      <td><strong>{r.patientName}</strong>{r.patientIdRef ? <div className="sub">ID: {r.patientIdRef}</div> : null}</td>
                      <td>{r.prescriberName || '—'}<div className="sub">Rx: {r.prescriptionRef}</div></td>
                      <td><span className={r.source === 'register' ? 'tag on' : 'tag'}>{r.recordedBy}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Modal open={logOpen} title="Log Controlled Dispensing" subtitle="Records a signed audit entry in the controlled-drug register." onClose={() => setLogOpen(false)}>
        <label className="field">Medicine
          <select value={productId || rxMeds[0]?.id || ''} onChange={(e) => setProductId(e.target.value)}>
            {rxMeds.map((m) => (
              <option key={m.id} value={m.id}>{m.name} ({m.sku})</option>
            ))}
          </select>
        </label>
        <div className="split-2">
          <label className="field">Patient Name
            <input value={patientName} onChange={(e) => setPatientName(e.target.value)} placeholder="Full name" />
          </label>
          <label className="field">Patient CNIC / ID (optional)
            <input value={patientIdRef} onChange={(e) => setPatientIdRef(e.target.value)} placeholder="e.g. 42101-..." />
          </label>
        </div>
        <div className="split-2">
          <label className="field">Prescriber / Doctor
            <input value={prescriberName} onChange={(e) => setPrescriberName(e.target.value)} placeholder="Dr. Name" />
          </label>
          <label className="field">Prescription Ref #
            <input value={prescriptionRef} onChange={(e) => setPrescriptionRef(e.target.value)} placeholder="RX-..." />
          </label>
        </div>
        <div className="split-2">
          <label className="field">Quantity
            <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </label>
          <label className="field">Batch Number
            <input value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} placeholder="Batch #" />
          </label>
        </div>
        <label className="field">Notes (optional)
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Pharmacist verification notes" />
        </label>
        <div className="modal-actions">
          <button type="button" className="btn-soft" onClick={() => setLogOpen(false)}>Cancel</button>
          <button type="button" className="btn-dark" disabled={saving} onClick={() => void submitRegister()}>
            {saving ? 'Saving…' : 'Record Entry'}
          </button>
        </div>
      </Modal>
    </div>
  )
}
