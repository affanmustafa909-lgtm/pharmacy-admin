import { useCallback, useEffect, useState } from 'react'
import { Plus, Search, Stethoscope, UserCheck } from 'lucide-react'
import { Modal } from '../components/Modal'
import { useDashboard } from '../context/DashboardContext'
import { formatWhen, money } from '../lib/format'
import { apiFetch } from '../services/http'

interface ReferralRow {
  id: string
  patientName: string
  patientPhone: string
  prescriptionNo: string
  orderAmount: number
  notes: string
  referredAt: string
}

interface DoctorRow {
  id: string
  storeId: string
  name: string
  specialty: string
  clinic: string
  phone: string
  email: string
  licenseNo: string
  commissionPct: number
  notes: string
  active: boolean
  referralCount: number
  referralVolume: number
  estimatedCommission: number
  referrals: ReferralRow[]
}

export function DoctorCRMPage() {
  const { snapshot, activeStoreId, notify } = useDashboard()
  const stores = snapshot?.pharmacies ?? []
  const [storeId, setStoreId] = useState(activeStoreId || stores[0]?.id || '')
  const effectiveStoreId = activeStoreId || storeId || stores[0]?.id || ''

  const [query, setQuery] = useState('')
  const [items, setItems] = useState<DoctorRow[]>([])
  const [loading, setLoading] = useState(true)

  const [docModal, setDocModal] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [docForm, setDocForm] = useState({
    name: '',
    specialty: '',
    clinic: '',
    phone: '',
    email: '',
    licenseNo: '',
    commissionPct: '0',
    notes: '',
  })

  const [refDoctor, setRefDoctor] = useState<DoctorRow | null>(null)
  const [refForm, setRefForm] = useState({
    patientName: '',
    patientPhone: '',
    prescriptionNo: '',
    orderAmount: '0',
    notes: '',
  })
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!effectiveStoreId) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const params = new URLSearchParams({ storeId: effectiveStoreId })
      if (query.trim()) params.set('q', query.trim())
      const res = (await apiFetch(`/admin/erp/doctors?${params.toString()}`)) as { items: DoctorRow[] }
      setItems(res.items ?? [])
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Failed to load doctors')
    } finally {
      setLoading(false)
    }
  }, [effectiveStoreId, query, notify])

  useEffect(() => {
    void load()
  }, [load])

  const openNewDoctor = () => {
    setEditId(null)
    setDocForm({ name: '', specialty: '', clinic: '', phone: '', email: '', licenseNo: '', commissionPct: '0', notes: '' })
    setDocModal(true)
  }

  const openEditDoctor = (doc: DoctorRow) => {
    setEditId(doc.id)
    setDocForm({
      name: doc.name,
      specialty: doc.specialty,
      clinic: doc.clinic,
      phone: doc.phone,
      email: doc.email,
      licenseNo: doc.licenseNo,
      commissionPct: String(doc.commissionPct ?? 0),
      notes: doc.notes,
    })
    setDocModal(true)
  }

  const saveDoctor = async () => {
    if (!docForm.name.trim()) {
      notify('Doctor name is required')
      return
    }
    setBusy(true)
    try {
      const payload = {
        storeId: effectiveStoreId,
        name: docForm.name.trim(),
        specialty: docForm.specialty.trim(),
        clinic: docForm.clinic.trim(),
        phone: docForm.phone.trim(),
        email: docForm.email.trim(),
        licenseNo: docForm.licenseNo.trim(),
        commissionPct: Number(docForm.commissionPct) || 0,
        notes: docForm.notes.trim(),
      }
      if (editId) {
        await apiFetch(`/admin/erp/doctors/${editId}`, { method: 'PATCH', body: JSON.stringify(payload) })
        notify('Doctor profile updated')
      } else {
        await apiFetch('/admin/erp/doctors', { method: 'POST', body: JSON.stringify(payload) })
        notify('Doctor added to directory')
      }
      setDocModal(false)
      await load()
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not save doctor')
    } finally {
      setBusy(false)
    }
  }

  const toggleActive = async (doc: DoctorRow) => {
    try {
      await apiFetch(`/admin/erp/doctors/${doc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !doc.active }),
      })
      notify(doc.active ? `${doc.name} marked inactive` : `${doc.name} activated`)
      await load()
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Failed to update status')
    }
  }

  const saveReferral = async () => {
    if (!refDoctor) return
    if (!refForm.patientName.trim()) {
      notify('Patient name is required')
      return
    }
    setBusy(true)
    try {
      await apiFetch(`/admin/erp/doctors/${refDoctor.id}/referrals`, {
        method: 'POST',
        body: JSON.stringify({
          patientName: refForm.patientName.trim(),
          patientPhone: refForm.patientPhone.trim(),
          prescriptionNo: refForm.prescriptionNo.trim(),
          orderAmount: Number(refForm.orderAmount) || 0,
          notes: refForm.notes.trim(),
        }),
      })
      notify(`Referral logged for ${refDoctor.name}`)
      setRefDoctor(null)
      setRefForm({ patientName: '', patientPhone: '', prescriptionNo: '', orderAmount: '0', notes: '' })
      await load()
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Failed to log referral')
    } finally {
      setBusy(false)
    }
  }

  const totalReferrals = items.reduce((s, d) => s + d.referralCount, 0)
  const totalVolume = items.reduce((s, d) => s + d.referralVolume, 0)
  const totalCommission = items.reduce((s, d) => s + d.estimatedCommission, 0)

  return (
    <div className="erp-stack">
      <div className="erp-page-head">
        <div>
          <h1 className="erp-h1">Doctor CRM &amp; Referrals</h1>
          <p className="erp-sub">Manage prescribing doctors, clinics, prescription referrals, and commission tracking.</p>
        </div>
        <div className="erp-topbar-right">
          {!activeStoreId ? (
            <select className="select" value={effectiveStoreId} onChange={(e) => setStoreId(e.target.value)} aria-label="Branch">
              {stores.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          ) : null}
          <button type="button" className="btn-dark" onClick={openNewDoctor}>
            <Plus size={14} /> Add Doctor
          </button>
        </div>
      </div>

      <div className="erp-kpi-grid">
        <div className="erp-kpi-card highlight">
          <span className="erp-kpi-label">Active Doctors</span>
          <div className="erp-kpi-val">{items.filter((d) => d.active).length}</div>
          <span className="erp-kpi-hint">{items.length} total in directory</span>
        </div>
        <div className="erp-kpi-card">
          <span className="erp-kpi-label">Total Referrals</span>
          <div className="erp-kpi-val">{totalReferrals}</div>
          <span className="erp-kpi-hint">Logged prescriptions</span>
        </div>
        <div className="erp-kpi-card highlight">
          <span className="erp-kpi-label">Referral Volume</span>
          <div className="erp-kpi-val">{money(totalVolume)}</div>
          <span className="erp-kpi-hint">Attributed order value</span>
        </div>
        <div className="erp-kpi-card">
          <span className="erp-kpi-label">Est. Commission</span>
          <div className="erp-kpi-val">{money(totalCommission)}</div>
          <span className="erp-kpi-hint">Based on doctor %</span>
        </div>
      </div>

      <div className="page-toolbar">
        <div className="search-inline">
          <Search size={15} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search doctor, specialty, clinic, PMDC/license, phone…"
          />
        </div>
      </div>

      <section className="card table-wrap">
        {loading ? (
          <div className="empty">Loading doctors…</div>
        ) : items.length === 0 ? (
          <div className="empty">
            <Stethoscope size={24} style={{ opacity: 0.45, marginBottom: 6 }} />
            <div>No doctors found for this branch yet. Click “Add Doctor” to register one.</div>
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>DOCTOR</th>
                <th>SPECIALTY / CLINIC</th>
                <th>CONTACT / LICENSE</th>
                <th>REFERRALS</th>
                <th>VOLUME</th>
                <th>COMMISSION</th>
                <th>STATUS</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {items.map((doc) => (
                <tr key={doc.id}>
                  <td>
                    <strong>{doc.name}</strong>
                    {doc.notes ? <div className="sub">{doc.notes}</div> : null}
                  </td>
                  <td>
                    <div>{doc.specialty || 'General'}</div>
                    <div className="sub">{doc.clinic || '—'}</div>
                  </td>
                  <td>
                    <div>{doc.phone || '—'}</div>
                    <div className="sub">{doc.licenseNo ? `Reg: ${doc.licenseNo}` : doc.email || '—'}</div>
                  </td>
                  <td>
                    <strong>{doc.referralCount}</strong>
                    {doc.referrals[0] ? (
                      <div className="sub">Last: {formatWhen(doc.referrals[0].referredAt)}</div>
                    ) : null}
                  </td>
                  <td>{money(doc.referralVolume)}</td>
                  <td>
                    {doc.commissionPct}% · <strong>{money(doc.estimatedCommission)}</strong>
                  </td>
                  <td>
                    <span className={`erp-badge ${doc.active ? 'erp-badge-green' : 'erp-badge-slate'}`}>
                      {doc.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    <div className="inline-actions">
                      <button type="button" className="btn-soft" onClick={() => setRefDoctor(doc)}>
                        <UserCheck size={13} /> Log Referral
                      </button>
                      <button type="button" className="btn-soft" onClick={() => openEditDoctor(doc)}>
                        Edit
                      </button>
                      <button type="button" className="btn-soft" onClick={() => void toggleActive(doc)}>
                        {doc.active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <Modal open={docModal} onClose={() => setDocModal(false)} title={editId ? 'Edit Doctor' : 'Add Doctor'}>
        <div className="erp-stack">
          <label className="field">
            <span>Doctor Name *</span>
            <input value={docForm.name} onChange={(e) => setDocForm((f) => ({ ...f, name: e.target.value }))} placeholder="Dr. Ayesha Khan" />
          </label>
          <div className="grid-2">
            <label className="field">
              <span>Specialty</span>
              <input value={docForm.specialty} onChange={(e) => setDocForm((f) => ({ ...f, specialty: e.target.value }))} placeholder="Cardiology / General Physician" />
            </label>
            <label className="field">
              <span>Clinic / Hospital</span>
              <input value={docForm.clinic} onChange={(e) => setDocForm((f) => ({ ...f, clinic: e.target.value }))} placeholder="City Medical Center" />
            </label>
          </div>
          <div className="grid-2">
            <label className="field">
              <span>Phone</span>
              <input value={docForm.phone} onChange={(e) => setDocForm((f) => ({ ...f, phone: e.target.value }))} placeholder="0300-1234567" />
            </label>
            <label className="field">
              <span>PMDC / License No</span>
              <input value={docForm.licenseNo} onChange={(e) => setDocForm((f) => ({ ...f, licenseNo: e.target.value }))} placeholder="PMDC-12345" />
            </label>
          </div>
          <div className="grid-2">
            <label className="field">
              <span>Email</span>
              <input value={docForm.email} onChange={(e) => setDocForm((f) => ({ ...f, email: e.target.value }))} placeholder="doctor@clinic.pk" />
            </label>
            <label className="field">
              <span>Referral Commission (%)</span>
              <input type="number" min="0" max="50" step="0.5" value={docForm.commissionPct} onChange={(e) => setDocForm((f) => ({ ...f, commissionPct: e.target.value }))} />
            </label>
          </div>
          <label className="field">
            <span>Notes</span>
            <input value={docForm.notes} onChange={(e) => setDocForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Timings or agreement notes" />
          </label>
          <div className="inline-actions">
            <button type="button" className="btn-soft" onClick={() => setDocModal(false)}>Cancel</button>
            <button type="button" className="btn-dark" disabled={busy} onClick={() => void saveDoctor()}>
              {busy ? 'Saving…' : editId ? 'Save Changes' : 'Add Doctor'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(refDoctor)} onClose={() => setRefDoctor(null)} title={`Log Referral — ${refDoctor?.name ?? ''}`}>
        <div className="erp-stack">
          <label className="field">
            <span>Patient Name *</span>
            <input value={refForm.patientName} onChange={(e) => setRefForm((f) => ({ ...f, patientName: e.target.value }))} placeholder="Patient full name" />
          </label>
          <div className="grid-2">
            <label className="field">
              <span>Patient Phone</span>
              <input value={refForm.patientPhone} onChange={(e) => setRefForm((f) => ({ ...f, patientPhone: e.target.value }))} placeholder="03xx-xxxxxxx" />
            </label>
            <label className="field">
              <span>Prescription / Order #</span>
              <input value={refForm.prescriptionNo} onChange={(e) => setRefForm((f) => ({ ...f, prescriptionNo: e.target.value }))} placeholder="RX-1042" />
            </label>
          </div>
          <label className="field">
            <span>Order Amount</span>
            <input type="number" min="0" step="0.01" value={refForm.orderAmount} onChange={(e) => setRefForm((f) => ({ ...f, orderAmount: e.target.value }))} />
          </label>
          <label className="field">
            <span>Notes</span>
            <input value={refForm.notes} onChange={(e) => setRefForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Optional note" />
          </label>
          <div className="inline-actions">
            <button type="button" className="btn-soft" onClick={() => setRefDoctor(null)}>Cancel</button>
            <button type="button" className="btn-dark" disabled={busy} onClick={() => void saveReferral()}>
              {busy ? 'Saving…' : 'Save Referral'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
