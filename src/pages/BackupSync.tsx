import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Database, Download, HardDriveDownload, RefreshCw, ShieldCheck } from 'lucide-react'
import { Modal } from '../components/Modal'
import { useDashboard } from '../context/DashboardContext'
import { formatWhen } from '../lib/format'
import { apiFetch } from '../services/http'

interface BackupHistoryRow {
  id: string
  filename: string
  backupType: string
  sizeBytes: number
  sha256: string
  status: string
  tableCount: number
  createdByEmail: string
  verifiedAt: string | null
  createdAt: string
}

interface BackupStatus {
  database: {
    engine: string
    connected: boolean
    checkedAt: string
    uptimeSeconds: number
  }
  counts: {
    stores: number
    products: number
    batches: number
    orders: number
    prescriptions: number
    customers: number
    suppliers: number
    doctors: number
    creditAccounts: number
    journalEntries: number
  }
  recentMigrations: Array<{ name: string; finishedAt: string | null }>
  history: BackupHistoryRow[]
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function BackupSyncPage() {
  const { activeStoreId, notify } = useDashboard()
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [restoreTarget, setRestoreTarget] = useState<BackupHistoryRow | null>(null)
  const [restoreDbName, setRestoreDbName] = useState('')
  const [restoreConfirm, setRestoreConfirm] = useState(false)
  const [restoreResult, setRestoreResult] = useState<{
    isolatedDatabase: string
    restoredCounts: Record<string, number>
  } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const qs = activeStoreId ? `?storeId=${encodeURIComponent(activeStoreId)}` : ''
      const res = (await apiFetch(`/admin/erp/backup/status${qs}`)) as BackupStatus
      setStatus(res)
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Failed to load backup status')
    } finally {
      setLoading(false)
    }
  }, [activeStoreId, notify])

  useEffect(() => {
    void load()
  }, [load])

  const createPgDump = async () => {
    setBusyAction('pg-dump')
    try {
      await apiFetch('/admin/erp/backup/pg-dump', {
        method: 'POST',
        body: JSON.stringify(activeStoreId ? { storeId: activeStoreId } : {}),
      })
      notify('Full PostgreSQL backup (pg_dump) created in private storage')
      await load()
    } catch (e) {
      notify(e instanceof Error ? e.message : 'pg_dump backup failed')
    } finally {
      setBusyAction(null)
    }
  }

  const verifyBackup = async (row: BackupHistoryRow) => {
    setBusyAction(`verify:${row.id}`)
    try {
      const res = (await apiFetch(`/admin/erp/backup/${row.id}/verify`, {
        method: 'POST',
        body: JSON.stringify(activeStoreId ? { storeId: activeStoreId } : {}),
      })) as { tableCount: number }
      notify(`Verified ${row.filename} (${res.tableCount} tables, SHA-256 OK)`)
      await load()
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Verification failed')
    } finally {
      setBusyAction(null)
    }
  }

  const openRestoreModal = (row: BackupHistoryRow) => {
    setRestoreTarget(row)
    setRestoreDbName(`hera_restore_qa_${Date.now().toString(36)}`)
    setRestoreConfirm(false)
    setRestoreResult(null)
  }

  const runIsolatedRestoreTest = async () => {
    if (!restoreTarget) return
    setBusyAction(`restore:${restoreTarget.id}`)
    try {
      const res = (await apiFetch(`/admin/erp/backup/${restoreTarget.id}/restore-test`, {
        method: 'POST',
        body: JSON.stringify({
          ...(activeStoreId ? { storeId: activeStoreId } : {}),
          confirmIsolatedRestore: restoreConfirm,
          targetDatabase: restoreDbName.trim(),
        }),
      })) as { isolatedDatabase: string; restoredCounts: Record<string, number> }
      setRestoreResult(res)
      notify(`Isolated restore test passed on ${res.isolatedDatabase} (auto-cleaned)`)
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Isolated restore test failed')
    } finally {
      setBusyAction(null)
    }
  }

  const exportSnapshot = async () => {
    setBusyAction('json')
    try {
      const res = await apiFetch('/admin/erp/backup/export', {
        method: 'POST',
        body: JSON.stringify(activeStoreId ? { storeId: activeStoreId } : {}),
      })
      const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `hera-pg-backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`
      a.click()
      URL.revokeObjectURL(url)
      notify('JSON master-data snapshot exported')
      await load()
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Backup export failed')
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <div className="erp-stack">
      <div className="erp-page-head">
        <div>
          <h1 className="erp-h1">Database Backup &amp; Sync</h1>
          <p className="erp-sub">
            Full PostgreSQL <code>pg_dump</code> backups stored privately, SHA-256 integrity checks, isolated restore tests, and JSON export.
          </p>
        </div>
        <div className="erp-topbar-right">
          <button type="button" className="btn-soft" onClick={() => void load()}>
            <RefreshCw size={13} /> Refresh
          </button>
          <button type="button" className="btn-soft" disabled={busyAction !== null} onClick={() => void exportSnapshot()}>
            <Download size={13} /> {busyAction === 'json' ? 'Exporting…' : 'Export JSON'}
          </button>
          <button type="button" className="btn-dark" disabled={busyAction !== null} onClick={() => void createPgDump()}>
            <HardDriveDownload size={13} /> {busyAction === 'pg-dump' ? 'Running pg_dump…' : 'Create Full Backup (pg_dump)'}
          </button>
        </div>
      </div>

      {loading && !status ? (
        <div className="card"><div className="empty">Checking PostgreSQL status…</div></div>
      ) : status ? (
        <>
          <div className="erp-kpi-grid">
            <div className="erp-kpi-card highlight">
              <span className="erp-kpi-label">Database Engine</span>
              <div className="erp-kpi-val" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckCircle2 size={20} /> {status.database.engine}
              </div>
              <span className="erp-kpi-hint">Connected · Uptime {Math.floor(status.database.uptimeSeconds / 60)}m</span>
            </div>
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Stores &amp; Catalog</span>
              <div className="erp-kpi-val">{status.counts.stores} / {status.counts.products}</div>
              <span className="erp-kpi-hint">{status.counts.batches} inventory batches</span>
            </div>
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Orders &amp; Rx</span>
              <div className="erp-kpi-val">{status.counts.orders} / {status.counts.prescriptions}</div>
              <span className="erp-kpi-hint">{status.counts.customers} customers · {status.counts.doctors} doctors</span>
            </div>
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Finance &amp; Khata</span>
              <div className="erp-kpi-val">{status.counts.journalEntries} / {status.counts.creditAccounts}</div>
              <span className="erp-kpi-hint">{status.counts.suppliers} suppliers</span>
            </div>
          </div>

          <section className="card table-wrap">
            <div className="card-head">
              <h3>Backup History ({status.history.length})</h3>
              <span className="sub">Private server-side storage (`private-backups/`)</span>
            </div>
            {status.history.length === 0 ? (
              <div className="empty">No backups recorded yet. Click “Create Full Backup (pg_dump)” to create one.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>FILENAME</th>
                    <th>TYPE</th>
                    <th>SIZE</th>
                    <th>TABLES</th>
                    <th>STATUS</th>
                    <th>CREATED</th>
                    <th>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {status.history.map((h) => (
                    <tr key={h.id}>
                      <td>
                        <code>{h.filename}</code>
                        <div className="sub">SHA-256: {h.sha256.slice(0, 12)}… · {h.createdByEmail}</div>
                      </td>
                      <td>{h.backupType}</td>
                      <td>{formatBytes(h.sizeBytes)}</td>
                      <td>{h.tableCount}</td>
                      <td>
                        <span className={`erp-badge ${h.status === 'verified' ? 'erp-badge-green' : 'erp-badge-amber'}`}>
                          {h.status}
                        </span>
                      </td>
                      <td>{formatWhen(h.createdAt)}</td>
                      <td>
                        {h.backupType === 'pg_dump' ? (
                          <div className="inline-actions">
                            <button
                              type="button"
                              className="btn-soft"
                              disabled={busyAction !== null}
                              onClick={() => void verifyBackup(h)}
                            >
                              <ShieldCheck size={13} /> Verify
                            </button>
                            <button
                              type="button"
                              className="btn-soft"
                              disabled={busyAction !== null}
                              onClick={() => openRestoreModal(h)}
                            >
                              Isolated Restore Test
                            </button>
                          </div>
                        ) : (
                          <span className="sub">Client download</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="card table-wrap">
            <div className="card-head">
              <h3><Database size={16} style={{ verticalAlign: '-3px', marginRight: 6 }} />Recent Prisma Migrations</h3>
              <span className="sub">Checked {formatWhen(status.database.checkedAt)}</span>
            </div>
            {status.recentMigrations.length === 0 ? (
              <div className="empty">No migration metadata available.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>MIGRATION NAME</th>
                    <th>APPLIED AT</th>
                    <th>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {status.recentMigrations.map((m) => (
                    <tr key={m.name}>
                      <td><code>{m.name}</code></td>
                      <td>{m.finishedAt ? formatWhen(m.finishedAt) : '—'}</td>
                      <td><span className="erp-badge erp-badge-green">Applied</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      ) : null}

      <Modal open={Boolean(restoreTarget)} onClose={() => setRestoreTarget(null)} title="Isolated Restore Test">
        <div className="erp-stack">
          <p className="sub">
            This safely restores <code>{restoreTarget?.filename}</code> into a temporary isolated database (never the active <code>hera</code> database), verifies row counts, and drops the temporary database immediately after.
          </p>
          <label className="field">
            <span>Temporary Isolated Database Name (must start with <code>hera_restore_qa_</code>)</span>
            <input value={restoreDbName} onChange={(e) => setRestoreDbName(e.target.value)} />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <input type="checkbox" checked={restoreConfirm} onChange={(e) => setRestoreConfirm(e.target.checked)} />
            <span>I confirm this is an isolated temporary restore test and will not touch the active database.</span>
          </label>
          {restoreResult ? (
            <div className="banner">
              <strong>Restore Test Passed ({restoreResult.isolatedDatabase})</strong>
              <div className="sub">
                Stores: {restoreResult.restoredCounts.stores} · Products: {restoreResult.restoredCounts.products} · Orders: {restoreResult.restoredCounts.orders} · Journals: {restoreResult.restoredCounts.journals} · Doctors: {restoreResult.restoredCounts.doctors} (Temporary DB dropped)
              </div>
            </div>
          ) : null}
          <div className="inline-actions">
            <button type="button" className="btn-soft" onClick={() => setRestoreTarget(null)}>Close</button>
            <button
              type="button"
              className="btn-dark"
              disabled={!restoreConfirm || busyAction !== null}
              onClick={() => void runIsolatedRestoreTest()}
            >
              {busyAction?.startsWith('restore:') ? 'Restoring & Verifying…' : 'Run Isolated Restore Test'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
