import { useCallback, useEffect, useState } from 'react'
import { Mail, Shield, UserMinus, UserPlus } from 'lucide-react'
import { Modal } from '../components/Modal'
import { Toggle } from '../components/Toggle'
import { useDashboard } from '../context/DashboardContext'
import { deskRoleLabel, formatWhen, money } from '../lib/format'
import { apiFetch } from '../services/http'
import type { DeskRole, StaffInvite, TeamMember } from '../types'

const ROLES: DeskRole[] = ['OWNER', 'STORE_MANAGER', 'PHARMACIST', 'ORDER_STAFF']

export function TeamAccessPage() {
  const { activeStore, activeStoreId, snapshot, notify } = useDashboard()
  const isOwner = snapshot?.admin.roleKey === 'ADMIN' || snapshot?.admin.deskRole === 'OWNER'
  const pharmacies = snapshot?.pharmacies ?? []
  const [selectedStoreId, setSelectedStoreId] = useState<string>(() => pharmacies[0]?.id ?? '')
  const targetStoreId = activeStoreId || (isOwner ? selectedStoreId || pharmacies[0]?.id || '' : '')
  const targetStore = activeStore ?? pharmacies.find((p) => p.id === targetStoreId) ?? null
  const [members, setMembers] = useState<TeamMember[]>([])
  const [invites, setInvites] = useState<StaffInvite[]>([])
  const [loading, setLoading] = useState(true)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<DeskRole>('ORDER_STAFF')
  const [invitePrice, setInvitePrice] = useState(false)
  const [inviteRefund, setInviteRefund] = useState(false)
  const [inviteVerifyMedicines, setInviteVerifyMedicines] = useState(false)
  const [inviteModerateReviews, setInviteModerateReviews] = useState(false)
  const [editMember, setEditMember] = useState<TeamMember | null>(null)
  const [editRole, setEditRole] = useState<DeskRole>('ORDER_STAFF')
  const [editPrice, setEditPrice] = useState(false)
  const [editRefund, setEditRefund] = useState(false)
  const [editVerifyMedicines, setEditVerifyMedicines] = useState(false)
  const [editModerateReviews, setEditModerateReviews] = useState(false)
  const [workforce, setWorkforce] = useState<{
    summary: {
      totalStaff: number
      totalShifts: number
      openShifts: number
      totalRxProcessed: number
      pendingRxCount: number
      totalRiders: number
      totalDeliveries: number
      cancelledDeliveries: number
      totalAuditEvents: number
    }
    shifts: Array<{ key: string; staffName: string; storeName: string; shiftCount: number; openCount: number; openingTotal: number; varianceTotal: number }>
    pharmacistWorkload: Array<{ reviewer: string; reviewedCount: number; approvedCount: number; rejectedCount: number; avgReviewMinutes: number | null }>
    riderPerformance: Array<{ riderId: string; name: string; storeName: string; assignedCount: number; deliveredCount: number; cancelledCount: number; completionRate: number | null; codCollectedTotal: number; codReconciledTotal: number }>
    branchWorkforce: Array<{ storeId: string; storeCode: string; storeName: string; staffCount: number; shiftsCount: number; ridersCount: number; deliveredCount: number }>
    recentAudit: Array<{ id: string; actorName: string; actorRole: string; storeName: string; action: string; detail: string; createdAt: string }>
  } | null>(null)
  const [wfTab, setWfTab] = useState<'shifts' | 'pharmacists' | 'riders' | 'branches' | 'audit'>('shifts')

  useEffect(() => {
    if (!targetStoreId) return
    let cancelled = false
    apiFetch(`/admin/erp/intelligence/workforce?days=30&storeId=${encodeURIComponent(targetStoreId)}`)
      .then((res) => {
        if (!cancelled) setWorkforce(res as typeof workforce)
      })
      .catch(() => {
        if (!cancelled) setWorkforce(null)
      })
    return () => {
      cancelled = true
    }
  }, [targetStoreId])

  useEffect(() => {
    if (!activeStoreId && isOwner && !selectedStoreId && pharmacies[0]?.id) {
      setSelectedStoreId(pharmacies[0].id)
    }
  }, [activeStoreId, isOwner, pharmacies, selectedStoreId])

  const loadTeam = useCallback(async () => {
    if (!targetStoreId) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const payload = (await apiFetch(`/admin/stores/${encodeURIComponent(targetStoreId)}/team`)) as {
        members: TeamMember[]
        invites: StaffInvite[]
      }
      setMembers(payload.members)
      setInvites(payload.invites)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not load team')
    } finally {
      setLoading(false)
    }
  }, [notify, targetStoreId])

  useEffect(() => {
    void loadTeam()
  }, [loadTeam])

  if (!targetStoreId || !targetStore) {
    return (
      <div className="empty">
        <p className="sub">Open your assigned store workspace to manage team access.</p>
      </div>
    )
  }

  const pendingInvites = invites.filter((item) => item.status === 'pending')
  const acceptedInvites = invites.filter((item) => item.status === 'accepted')

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Team & Access</h1>
          <p className="sub">
            {targetStore.code ? (
              <>
                <strong>{targetStore.code}</strong>
                {' · '}
              </>
            ) : null}
            {targetStore.name} — invite staff, set desk roles, and control price or refund permissions.
          </p>
        </div>
        <div className="btn-row">
          {!activeStoreId && isOwner && pharmacies.length > 0 ? (
            <label className="field" style={{ minWidth: 210 }}>
              <span>Store</span>
              <select
                value={targetStoreId}
                onChange={(event) => setSelectedStoreId(event.target.value)}
              >
                {pharmacies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code ? `${p.code} · ${p.name}` : p.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <button className="btn-dark" type="button" onClick={() => setInviteOpen(true)}>
            <UserPlus size={15} /> Invite member
          </button>
        </div>
      </div>

      {loading ? (
        <div className="empty">Loading team…</div>
      ) : (
        <section className="split-2">
          <article className="card">
            <div className="block-head">
              <h2>Active members</h2>
              <span className="count-pill">{members.length}</span>
            </div>
            {members.length === 0 ? (
              <p className="sub">No members assigned yet.</p>
            ) : (
              members.map((member) => (
                <div className="fee-row" key={member.id}>
                  <div>
                    <strong>{member.name}</strong>
                    <p className="sub">
                      <Mail size={12} /> {member.email} · {deskRoleLabel(member.deskRole)}
                      {member.canChangePrice ? ' · price' : ''}
                      {member.canRefund ? ' · refunds' : ''}
                    </p>
                  </div>
                  <p className="sub">Since {formatWhen(member.createdAt)}</p>
                  <div className="btn-row">
                    <button
                      className="btn-soft"
                      type="button"
                      onClick={() => {
                        setEditMember(member)
                        setEditRole(member.deskRole)
                        setEditPrice(member.canChangePrice)
                        setEditRefund(member.canRefund)
                        setEditVerifyMedicines(member.canVerifyMedicines ?? false)
                        setEditModerateReviews(member.canModerateProductReviews ?? false)
                      }}
                    >
                      Change role
                    </button>
                    <button
                      className="btn-soft"
                      type="button"
                      onClick={() => {
                        if (!confirm(`Remove ${member.name} from this store?`)) return
                        void apiFetch(`/admin/assignments/${member.id}`, { method: 'DELETE' })
                          .then(loadTeam)
                          .then(() => notify('Member removed'))
                          .catch((error: unknown) => notify(error instanceof Error ? error.message : 'Could not remove member'))
                      }}
                    >
                      <UserMinus size={14} /> Remove
                    </button>
                  </div>
                </div>
              ))
            )}
          </article>

          <article className="card">
            <div className="block-head">
              <h2>Pending invites</h2>
              <span className="count-pill">{pendingInvites.length}</span>
            </div>
            {pendingInvites.length === 0 ? (
              <p className="sub">No pending invites.</p>
            ) : (
              pendingInvites.map((invite) => (
                <div className="fee-row" key={invite.id}>
                  <div>
                    <strong>{invite.email}</strong>
                    <p className="sub">
                      {deskRoleLabel(invite.deskRole)} · sent {formatWhen(invite.createdAt)}
                    </p>
                  </div>
                  <div className="btn-row">
                    <span className="tag off">Pending</span>
                    <button
                      className="btn-soft"
                      type="button"
                      onClick={() => {
                        void apiFetch(`/admin/invites/${invite.id}/revoke`, { method: 'POST' })
                          .then(loadTeam)
                          .then(() => notify('Invite revoked'))
                          .catch((error: unknown) => notify(error instanceof Error ? error.message : 'Could not revoke invite'))
                      }}
                    >
                      Revoke
                    </button>
                  </div>
                </div>
              ))
            )}

            <div className="block-head mt" style={{ marginTop: 24 }}>
              <h2>Recently accepted</h2>
              <span className="count-pill">{acceptedInvites.length}</span>
            </div>
            {acceptedInvites.length === 0 ? (
              <p className="sub">No accepted invites on record.</p>
            ) : (
              acceptedInvites.slice(0, 8).map((invite) => (
                <div className="profile-stat" key={invite.id}>
                  <span>{invite.email}</span>
                  <b>{invite.acceptedAt ? formatWhen(invite.acceptedAt) : 'Accepted'}</b>
                </div>
              ))
            )}
          </article>
        </section>
      )}

      {workforce ? (
        <section className="card mt">
          <div className="block-head" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div>
              <h2>Workforce &amp; Staff Performance (30D)</h2>
              <p className="sub">Shifts, pharmacist prescription review throughput, rider deliveries, and audit activity.</p>
            </div>
          </div>

          <div className="erp-kpi-grid mt">
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Assigned Staff</span>
              <div className="erp-kpi-val">{workforce.summary.totalStaff}</div>
            </div>
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Cash Shifts</span>
              <div className="erp-kpi-val">{workforce.summary.totalShifts}</div>
              <span className="erp-kpi-hint">{workforce.summary.openShifts} currently open</span>
            </div>
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Rx Processed</span>
              <div className="erp-kpi-val">{workforce.summary.totalRxProcessed}</div>
              <span className="erp-kpi-hint">{workforce.summary.pendingRxCount} pending</span>
            </div>
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Rider Deliveries</span>
              <div className="erp-kpi-val">{workforce.summary.totalDeliveries}</div>
              <span className="erp-kpi-hint">{workforce.summary.cancelledDeliveries} cancelled</span>
            </div>
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Audit Events</span>
              <div className="erp-kpi-val">{workforce.summary.totalAuditEvents}</div>
              <span className="erp-kpi-hint">Period total · recent list shows latest 40</span>
            </div>
          </div>

          <div className="btn-row mt" style={{ flexWrap: 'wrap', gap: 6 }}>
            {([
              ['shifts', 'Shifts & Cash'],
              ['pharmacists', 'Pharmacist Workload'],
              ['riders', 'Rider Performance'],
              ['branches', 'Branch Comparison'],
              ['audit', 'Recent Activity'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={wfTab === id ? 'chip is-on' : 'chip'}
                onClick={() => setWfTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {wfTab === 'shifts' ? (
            !workforce.shifts.length ? <div className="empty mt">No cash shifts recorded in the last 30 days.</div> : (
              <div className="table-wrap table-static mt">
                <table>
                  <thead><tr><th>Staff</th><th>Branch</th><th>Shifts</th><th>Open</th><th>Opening Total</th><th>Variance</th></tr></thead>
                  <tbody>
                    {workforce.shifts.map((s) => (
                      <tr key={s.key}>
                        <td><strong>{s.staffName}</strong></td>
                        <td>{s.storeName}</td>
                        <td>{s.shiftCount}</td>
                        <td>{s.openCount}</td>
                        <td>{money(s.openingTotal)}</td>
                        <td>{money(s.varianceTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : wfTab === 'pharmacists' ? (
            !workforce.pharmacistWorkload.length ? <div className="empty mt">No reviewed prescriptions in the last 30 days.</div> : (
              <div className="table-wrap table-static mt">
                <table>
                  <thead><tr><th>Pharmacist</th><th>Reviewed</th><th>Approved</th><th>Rejected</th><th>Avg Turnaround</th></tr></thead>
                  <tbody>
                    {workforce.pharmacistWorkload.map((p) => (
                      <tr key={p.reviewer}>
                        <td><strong>{p.reviewer}</strong></td>
                        <td>{p.reviewedCount}</td>
                        <td>{p.approvedCount}</td>
                        <td>{p.rejectedCount}</td>
                        <td>{p.avgReviewMinutes !== null ? `${p.avgReviewMinutes} min` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : wfTab === 'riders' ? (
            !workforce.riderPerformance.length ? <div className="empty mt">No rider assignments in the last 30 days.</div> : (
              <div className="table-wrap table-static mt">
                <table>
                  <thead><tr><th>Rider</th><th>Assigned</th><th>Delivered</th><th>Cancelled</th><th>Completion</th><th>COD Collected / Reconciled</th></tr></thead>
                  <tbody>
                    {workforce.riderPerformance.map((r) => (
                      <tr key={r.riderId}>
                        <td><strong>{r.name}</strong><div className="sub">{r.storeName}</div></td>
                        <td>{r.assignedCount}</td>
                        <td>{r.deliveredCount}</td>
                        <td>{r.cancelledCount}</td>
                        <td>{r.completionRate !== null ? `${r.completionRate}%` : '—'}</td>
                        <td>{money(r.codCollectedTotal)} / {money(r.codReconciledTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : wfTab === 'branches' ? (
            <div className="table-wrap table-static mt">
              <table>
                <thead><tr><th>Branch</th><th>Staff</th><th>Shifts</th><th>Riders</th><th>Delivered</th></tr></thead>
                <tbody>
                  {workforce.branchWorkforce.map((b) => (
                    <tr key={b.storeId}>
                      <td><strong>{b.storeCode}</strong> · {b.storeName}</td>
                      <td>{b.staffCount}</td>
                      <td>{b.shiftsCount}</td>
                      <td>{b.ridersCount}</td>
                      <td>{b.deliveredCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            !workforce.recentAudit.length ? <div className="empty mt">No audit events recorded in the last 30 days.</div> : (
              <div className="table-wrap table-static mt">
                <table>
                  <thead><tr><th>Actor</th><th>Action</th><th>Detail</th><th>When</th></tr></thead>
                  <tbody>
                    {workforce.recentAudit.slice(0, 20).map((a) => (
                      <tr key={a.id}>
                        <td><strong>{a.actorName}</strong><div className="sub">{a.actorRole}</div></td>
                        <td>{a.action}</td>
                        <td>{a.detail || '—'}</td>
                        <td>{formatWhen(a.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </section>
      ) : null}

      <Modal open={inviteOpen} title="Invite team member" subtitle="They receive an email to join this store desk." onClose={() => setInviteOpen(false)}>
        <label className="field">Email
          <input type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="colleague@hera.care" />
        </label>
        <label className="field">Desk role
          <select value={inviteRole} onChange={(event) => setInviteRole(event.target.value as DeskRole)}>
            {ROLES.filter((role) => role !== 'OWNER').map((role) => (
              <option key={role} value={role}>{deskRoleLabel(role)}</option>
            ))}
          </select>
        </label>
        {inviteRole === 'STORE_MANAGER' || inviteRole === 'PHARMACIST' ? (
          <>
            <div className="control-row">
              <span className="control-ico"><Shield size={16} /></span>
              <div>
                <strong>Can verify scanner medicines</strong>
                <p>Allow reviewing pending medicines, reports, and safety monographs.</p>
              </div>
              <Toggle on={inviteVerifyMedicines} label="Can verify scanner medicines" onClick={() => setInviteVerifyMedicines((value) => !value)} />
            </div>
            <div className="control-row">
              <span className="control-ico"><Shield size={16} /></span>
              <div>
                <strong>Can moderate product reviews</strong>
                <p>Allow approving or rejecting customer product reviews.</p>
              </div>
              <Toggle on={inviteModerateReviews} label="Can moderate product reviews" onClick={() => setInviteModerateReviews((value) => !value)} />
            </div>
          </>
        ) : null}
        {inviteRole === 'STORE_MANAGER' ? (
          <>
            <div className="control-row">
              <span className="control-ico"><Shield size={16} /></span>
              <div>
                <strong>Can change prices</strong>
                <p>Allow catalog price edits at the desk.</p>
              </div>
              <Toggle on={invitePrice} label="Can change prices" onClick={() => setInvitePrice((value) => !value)} />
            </div>
            <div className="control-row">
              <span className="control-ico"><Shield size={16} /></span>
              <div>
                <strong>Can issue refunds</strong>
                <p>Allow refund actions on orders.</p>
              </div>
              <Toggle on={inviteRefund} label="Can issue refunds" onClick={() => setInviteRefund((value) => !value)} />
            </div>
          </>
        ) : null}
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={() => setInviteOpen(false)}>Cancel</button>
          <button
            className="btn-dark"
            type="button"
            onClick={() => {
              const email = inviteEmail.trim()
              if (!email) {
                notify('Enter an email')
                return
              }
              void apiFetch(`/admin/stores/${encodeURIComponent(targetStoreId)}/invites`, {
                method: 'POST',
                body: JSON.stringify({
                  email,
                  deskRole: inviteRole,
                  canChangePrice: inviteRole === 'STORE_MANAGER' ? invitePrice : undefined,
                  canRefund: inviteRole === 'STORE_MANAGER' ? inviteRefund : undefined,
                  canVerifyMedicines: inviteRole === 'STORE_MANAGER' || inviteRole === 'PHARMACIST' ? inviteVerifyMedicines : false,
                  canModerateProductReviews: inviteRole === 'STORE_MANAGER' || inviteRole === 'PHARMACIST' ? inviteModerateReviews : false,
                }),
              })
                .then(async () => {
                  setInviteOpen(false)
                  setInviteEmail('')
                  setInviteRole('ORDER_STAFF')
                  setInvitePrice(false)
                  setInviteRefund(false)
                  await loadTeam()
                  notify('Invite sent')
                })
                .catch((error: unknown) => notify(error instanceof Error ? error.message : 'Could not send invite'))
            }}
          >
            Send invite
          </button>
        </div>
      </Modal>

      <Modal
        open={Boolean(editMember)}
        title={editMember ? `Edit ${editMember.name}` : 'Edit member'}
        subtitle="Update desk role and manager permissions."
        onClose={() => setEditMember(null)}
      >
        <label className="field">Desk role
          <select value={editRole} onChange={(event) => setEditRole(event.target.value as DeskRole)}>
            {ROLES.filter((role) => role !== 'OWNER').map((role) => (
              <option key={role} value={role}>{deskRoleLabel(role)}</option>
            ))}
          </select>
        </label>
        {editRole === 'STORE_MANAGER' || editRole === 'PHARMACIST' ? (
          <>
            <div className="control-row">
              <span className="control-ico"><Shield size={16} /></span>
              <div>
                <strong>Can verify scanner medicines</strong>
                <p>Allow reviewing pending medicines, reports, and safety monographs.</p>
              </div>
              <Toggle on={editVerifyMedicines} label="Can verify scanner medicines" onClick={() => setEditVerifyMedicines((value) => !value)} />
            </div>
            <div className="control-row">
              <span className="control-ico"><Shield size={16} /></span>
              <div>
                <strong>Can moderate product reviews</strong>
                <p>Allow approving or rejecting customer product reviews.</p>
              </div>
              <Toggle on={editModerateReviews} label="Can moderate product reviews" onClick={() => setEditModerateReviews((value) => !value)} />
            </div>
          </>
        ) : null}
        {editRole === 'STORE_MANAGER' ? (
          <>
            <div className="control-row">
              <span className="control-ico"><Shield size={16} /></span>
              <div><strong>Can change prices</strong></div>
              <Toggle on={editPrice} label="Can change prices" onClick={() => setEditPrice((value) => !value)} />
            </div>
            <div className="control-row">
              <span className="control-ico"><Shield size={16} /></span>
              <div><strong>Can issue refunds</strong></div>
              <Toggle on={editRefund} label="Can issue refunds" onClick={() => setEditRefund((value) => !value)} />
            </div>
          </>
        ) : null}
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={() => setEditMember(null)}>Cancel</button>
          <button
            className="btn-dark"
            type="button"
            onClick={() => {
              if (!editMember) return
              void apiFetch(`/admin/assignments/${editMember.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                  deskRole: editRole,
                  canChangePrice: editRole === 'STORE_MANAGER' ? editPrice : false,
                  canRefund: editRole === 'STORE_MANAGER' ? editRefund : false,
                  canVerifyMedicines: editRole === 'STORE_MANAGER' || editRole === 'PHARMACIST' ? editVerifyMedicines : false,
                  canModerateProductReviews: editRole === 'STORE_MANAGER' || editRole === 'PHARMACIST' ? editModerateReviews : false,
                }),
              })
                .then(async () => {
                  setEditMember(null)
                  await loadTeam()
                  notify('Member updated')
                })
                .catch((error: unknown) => notify(error instanceof Error ? error.message : 'Could not update member'))
            }}
          >
            Save
          </button>
        </div>
      </Modal>
    </>
  )
}