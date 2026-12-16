import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Banknote,
  BookOpen,
  Download,
  FileText,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react'
import { Modal } from '../components/Modal'
import { useDashboard } from '../context/DashboardContext'
import { formatWhen, money } from '../lib/format'
import { API_BASE, apiFetch, authToken } from '../services/http'

interface KhataAccount {
  id: string
  storeId: string
  storeName: string
  customerId: string | null
  customerEmail: string
  customerType: 'registered' | 'walk_in'
  customerName: string
  phone: string
  address: string
  notes: string
  creditLimit: number
  currentBalance: number
  availableCredit: number
  utilizationPct: number
  status: 'active' | 'suspended'
  dueDays: number | null
  overdueAmount: number
  isOverdue: boolean
  lastTransactionAt: string | null
}

interface KhataSummary {
  totalOutstanding: number
  accountsWithBalance: number
  overdueAccounts: number
  nearLimitCount: number
  todayCreditSales: number
  todayRecoveries: number
}

interface LedgerEntry {
  id: string
  entryType: 'credit_sale' | 'payment' | 'return_credit' | 'adjustment'
  debit: number
  credit: number
  balanceAfter: number
  paymentMethod: string
  receiptNumber: string | null
  reference: string
  notes: string
  orderNumber: string
  cashShiftId: string | null
  dueDate: string | null
  occurredAt: string
}

interface RegisteredCustomer {
  id: string
  name: string
  phone: string
  email: string
  alreadyLinked: boolean
}

type KhataTab = 'accounts' | 'reports'
type ReportType = 'outstanding' | 'branches' | 'overdue' | 'recoveries' | 'credit_sales'

function newRequestId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function KhataPage() {
  const { snapshot, activeStoreId, notify } = useDashboard()
  const stores = snapshot?.pharmacies ?? []
  const [storeId, setStoreId] = useState(activeStoreId || '')
  const effectiveStoreId = activeStoreId || storeId

  const [tab, setTab] = useState<KhataTab>('accounts')
  const [q, setQ] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all')
  const [typeFilter, setTypeFilter] = useState<'all' | 'registered' | 'walk_in'>('all')
  const [overdueOnly, setOverdueOnly] = useState(false)
  const [nearLimit, setNearLimit] = useState(false)
  const [sort, setSort] = useState<'balance_desc' | 'name_asc' | 'recent'>('balance_desc')
  const [page, setPage] = useState(1)

  const [summary, setSummary] = useState<KhataSummary>({
    totalOutstanding: 0,
    accountsWithBalance: 0,
    overdueAccounts: 0,
    nearLimitCount: 0,
    todayCreditSales: 0,
    todayRecoveries: 0,
  })
  const [accounts, setAccounts] = useState<KhataAccount[]>([])
  const [totalPages, setTotalPages] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [loading, setLoading] = useState(true)

  // Create Account Modal
  const [createOpen, setCreateOpen] = useState(false)
  const [createStoreId, setCreateStoreId] = useState(effectiveStoreId || stores[0]?.id || '')
  const [createType, setCreateType] = useState<'walk_in' | 'registered'>('walk_in')
  const [regSearch, setRegSearch] = useState('')
  const [regResults, setRegResults] = useState<RegisteredCustomer[]>([])
  const [selectedReg, setSelectedReg] = useState<RegisteredCustomer | null>(null)
  const [cName, setCName] = useState('')
  const [cPhone, setCPhone] = useState('')
  const [cAddress, setCAddress] = useState('')
  const [cNotes, setCNotes] = useState('')
  const [cLimit, setCLimit] = useState('5000')
  const [cDueDays, setCDueDays] = useState('')
  const [creating, setCreating] = useState(false)

  // Account Details & Ledger Modal
  const [detailOpen, setDetailOpen] = useState(false)
  const [detailAccount, setDetailAccount] = useState<KhataAccount | null>(null)
  const [detailEntries, setDetailEntries] = useState<LedgerEntry[]>([])
  const [detailLoading, setDetailLoading] = useState(false)

  // Payment Recovery Modal
  const [payOpen, setPayOpen] = useState(false)
  const [payAccount, setPayAccount] = useState<KhataAccount | null>(null)
  const [payAmount, setPayAmount] = useState('')
  const [payMethod, setPayMethod] = useState<'Cash' | 'Card' | 'Bank' | 'JazzCash' | 'Easypaisa'>('Cash')
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [payRef, setPayRef] = useState('')
  const [payNotes, setPayNotes] = useState('')
  const [payReqId, setPayReqId] = useState(() => newRequestId('kpay'))
  const [paying, setPaying] = useState(false)

  // Limit & Status Modal
  const [ctrlOpen, setCtrlOpen] = useState(false)
  const [ctrlAccount, setCtrlAccount] = useState<KhataAccount | null>(null)
  const [ctrlLimit, setCtrlLimit] = useState('')
  const [ctrlDueDays, setCtrlDueDays] = useState('')
  const [ctrlStatus, setCtrlStatus] = useState<'active' | 'suspended'>('active')
  const [ctrlSaving, setCtrlSaving] = useState(false)

  // Reports State
  const [reportType, setReportType] = useState<ReportType>('outstanding')
  const [reportFrom, setReportFrom] = useState('')
  const [reportTo, setReportTo] = useState('')
  const [reportHeaders, setReportHeaders] = useState<string[]>([])
  const [reportRows, setReportRows] = useState<Array<Record<string, string | number | null>>>([])
  const [reportLoading, setReportLoading] = useState(false)

  const loadAccounts = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        status: statusFilter,
        customerType: typeFilter,
        sort,
        page: String(page),
        limit: '20',
      })
      if (effectiveStoreId) params.set('storeId', effectiveStoreId)
      if (q.trim()) params.set('q', q.trim())
      if (overdueOnly) params.set('overdueOnly', 'true')
      if (nearLimit) params.set('nearLimit', 'true')

      const res = (await apiFetch(`/admin/erp/khata/accounts?${params}`)) as {
        summary: KhataSummary
        items: KhataAccount[]
        pagination: { totalPages: number; total: number }
      }
      setSummary(res.summary)
      setAccounts(res.items)
      setTotalPages(res.pagination.totalPages)
      setTotalCount(res.pagination.total)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load Khata accounts')
    } finally {
      setLoading(false)
    }
  }, [effectiveStoreId, q, statusFilter, typeFilter, overdueOnly, nearLimit, sort, page, notify])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAccounts()
    }, 180)
    return () => window.clearTimeout(timer)
  }, [loadAccounts])

  const loadReport = useCallback(async () => {
    if (tab !== 'reports') return
    setReportLoading(true)
    try {
      const params = new URLSearchParams({ type: reportType, format: 'json' })
      if (effectiveStoreId) params.set('storeId', effectiveStoreId)
      if (reportFrom) params.set('from', reportFrom)
      if (reportTo) params.set('to', reportTo)
      const res = (await apiFetch(`/admin/erp/khata/reports?${params}`)) as {
        headers: string[]
        rows: Array<Record<string, string | number | null>>
      }
      setReportHeaders(res.headers)
      setReportRows(res.rows)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load Khata report')
    } finally {
      setReportLoading(false)
    }
  }, [tab, reportType, effectiveStoreId, reportFrom, reportTo, notify])

  useEffect(() => {
    void loadReport()
  }, [loadReport])

  async function searchRegisteredCustomers(term: string) {
    setRegSearch(term)
    const targetStore = effectiveStoreId || createStoreId
    try {
      const params = new URLSearchParams()
      if (targetStore) params.set('storeId', targetStore)
      if (term.trim()) params.set('q', term.trim())
      const res = (await apiFetch(`/admin/erp/khata/customers?${params}`)) as { items: RegisteredCustomer[] }
      setRegResults(res.items)
    } catch {
      setRegResults([])
    }
  }

  function openCreateModal() {
    setCreateStoreId(effectiveStoreId || stores[0]?.id || '')
    setCreateType('walk_in')
    setRegSearch('')
    setSelectedReg(null)
    setCName('')
    setCPhone('')
    setCAddress('')
    setCNotes('')
    setCLimit('5000')
    setCDueDays('')
    setCreateOpen(true)
    void searchRegisteredCustomers('')
  }

  async function submitCreateAccount(e: React.FormEvent) {
    e.preventDefault()
    const targetStore = effectiveStoreId || createStoreId
    if (!targetStore) {
      notify('Select a branch first')
      return
    }
    if (createType === 'registered' && !selectedReg) {
      notify('Select a registered customer')
      return
    }
    setCreating(true)
    try {
      await apiFetch('/admin/erp/khata/accounts', {
        method: 'POST',
        body: JSON.stringify({
          storeId: targetStore,
          customerType: createType,
          customerId: createType === 'registered' ? selectedReg?.id : undefined,
          customerName: createType === 'registered' ? selectedReg?.name : cName.trim(),
          phone: cPhone.trim() || selectedReg?.phone || '',
          address: cAddress.trim(),
          notes: cNotes.trim(),
          creditLimit: Number(cLimit) || 0,
          dueDays: cDueDays.trim() ? Number(cDueDays) : null,
        }),
      })
      notify('Khata account created')
      setCreateOpen(false)
      await loadAccounts()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create Khata account')
    } finally {
      setCreating(false)
    }
  }

  async function openDetails(account: KhataAccount) {
    setDetailAccount(account)
    setDetailEntries([])
    setDetailOpen(true)
    setDetailLoading(true)
    try {
      const res = (await apiFetch(`/admin/erp/khata/accounts/${encodeURIComponent(account.id)}`)) as {
        account: KhataAccount
        entries: LedgerEntry[]
      }
      setDetailAccount(res.account)
      setDetailEntries(res.entries)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load ledger')
    } finally {
      setDetailLoading(false)
    }
  }

  function openPaymentModal(account: KhataAccount) {
    setPayAccount(account)
    setPayAmount(account.currentBalance > 0 ? String(account.currentBalance) : '')
    setPayMethod('Cash')
    setPayDate(new Date().toISOString().slice(0, 10))
    setPayRef('')
    setPayNotes('')
    setPayReqId(newRequestId('kpay'))
    setPayOpen(true)
  }

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault()
    if (!payAccount) return
    const amt = Number(payAmount)
    if (!Number.isFinite(amt) || amt <= 0) {
      notify('Enter a payment amount greater than 0')
      return
    }
    if (amt > payAccount.currentBalance) {
      notify(`Payment exceeds outstanding balance (${money(payAccount.currentBalance)})`)
      return
    }
    setPaying(true)
    try {
      const res = (await apiFetch(`/admin/erp/khata/accounts/${encodeURIComponent(payAccount.id)}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: amt,
          paymentMethod: payMethod,
          paymentDate: payDate,
          reference: payRef.trim(),
          notes: payNotes.trim(),
          requestId: payReqId,
        }),
      })) as { entry: LedgerEntry; repeated: boolean }
      notify(
        res.repeated
          ? 'Payment already recorded'
          : `Recovered ${money(amt)} · Receipt ${res.entry.receiptNumber ?? ''}`,
      )
      setPayOpen(false)
      await loadAccounts()
      if (detailOpen && detailAccount?.id === payAccount.id) {
        await openDetails(payAccount)
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not record payment')
    } finally {
      setPaying(false)
    }
  }

  function openControlModal(account: KhataAccount) {
    setCtrlAccount(account)
    setCtrlLimit(String(account.creditLimit))
    setCtrlDueDays(account.dueDays ? String(account.dueDays) : '')
    setCtrlStatus(account.status)
    setCtrlOpen(true)
  }

  async function submitControl(e: React.FormEvent) {
    e.preventDefault()
    if (!ctrlAccount) return
    setCtrlSaving(true)
    try {
      await apiFetch(`/admin/erp/khata/accounts/${encodeURIComponent(ctrlAccount.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          creditLimit: Number(ctrlLimit) || 0,
          dueDays: ctrlDueDays.trim() ? Number(ctrlDueDays) : null,
          status: ctrlStatus,
        }),
      })
      notify('Khata account controls updated')
      setCtrlOpen(false)
      await loadAccounts()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update account')
    } finally {
      setCtrlSaving(false)
    }
  }

  function downloadCsv(type: ReportType | 'ledger', accountId?: string) {
    const params = new URLSearchParams({ type, format: 'csv' })
    if (effectiveStoreId) params.set('storeId', effectiveStoreId)
    if (accountId) params.set('accountId', accountId)
    if (reportFrom) params.set('from', reportFrom)
    if (reportTo) params.set('to', reportTo)
    const token = authToken()
    fetch(`${API_BASE}/admin/erp/khata/reports?${params}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then(async (r) => {
        if (!r.ok) throw new Error('Export failed')
        const ct = r.headers.get('content-type') || ''
        if (!ct.includes('text/csv')) throw new Error('Invalid CSV response')
        const blob = await r.blob()
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `khata-${type}.csv`
        document.body.appendChild(a)
        a.click()
        a.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
      })
      .catch((err) => {
        notify(err instanceof Error ? err.message : 'Could not export CSV')
      })
  }

  return (
    <div className="erp-stack">
      <div className="erp-page-head">
        <div>
          <h1 className="erp-h1">Khata / Credit Management</h1>
          <p className="erp-sub">
            Customer credit accounts, branch-wise limits, POS credit sales, payment recoveries, and immutable ledgers.
          </p>
        </div>
        <div className="btn-row">
          {!activeStoreId ? (
            <select
              className="select"
              value={storeId}
              onChange={(e) => {
                setStoreId(e.target.value)
                setPage(1)
              }}
              aria-label="Branch"
            >
              <option value="">All branches</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : null}
          <button type="button" className="btn-dark" onClick={openCreateModal}>
            <Plus size={15} style={{ marginRight: 5, verticalAlign: '-2px' }} />
            New Khata Account
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="erp-kpi-grid">
        <div className="card">
          <div className="sub">Total Outstanding Credit</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{money(summary.totalOutstanding)}</div>
        </div>
        <div className="card">
          <div className="sub">Customers with Balance</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{summary.accountsWithBalance}</div>
        </div>
        <div className="card">
          <div className="sub">Overdue Accounts</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4, color: summary.overdueAccounts > 0 ? '#b91c1c' : undefined }}>
            {summary.overdueAccounts}
          </div>
        </div>
        <div className="card">
          <div className="sub">Today&apos;s Credit Sales</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{money(summary.todayCreditSales)}</div>
        </div>
        <div className="card">
          <div className="sub">Today&apos;s Recoveries</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4, color: '#0f766e' }}>
            {money(summary.todayRecoveries)}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="hub-tabs" role="tablist" aria-label="Khata sections">
        <button type="button" role="tab" aria-selected={tab === 'accounts'} className={tab === 'accounts' ? 'chip on' : 'chip'} onClick={() => setTab('accounts')}>
          <BookOpen size={14} style={{ marginRight: 5, verticalAlign: '-2px' }} />
          Customer Accounts
        </button>
        <button type="button" role="tab" aria-selected={tab === 'reports'} className={tab === 'reports' ? 'chip on' : 'chip'} onClick={() => setTab('reports')}>
          <FileText size={14} style={{ marginRight: 5, verticalAlign: '-2px' }} />
          Khata Reports &amp; CSV
        </button>
      </div>

      {tab === 'accounts' ? (
        <div className="card">
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div className="erp-search-box" style={{ flex: '1 1 220px' }}>
              <Search size={15} />
              <input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value)
                  setPage(1)
                }}
                placeholder="Search customer name, phone, or ID..."
              />
            </div>
            <select
              className="select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')
                setPage(1)
              }}
              aria-label="Status filter"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
            <select
              className="select"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as 'all' | 'registered' | 'walk_in')
                setPage(1)
              }}
              aria-label="Customer type filter"
            >
              <option value="all">All types</option>
              <option value="registered">Registered</option>
              <option value="walk_in">Walk-in</option>
            </select>
            <select
              className="select"
              value={sort}
              onChange={(e) => setSort(e.target.value as 'balance_desc' | 'name_asc' | 'recent')}
              aria-label="Sort accounts"
            >
              <option value="balance_desc">Highest balance</option>
              <option value="name_asc">Name A–Z</option>
              <option value="recent">Recent activity</option>
            </select>
            <button
              type="button"
              className={overdueOnly ? 'chip on' : 'chip'}
              onClick={() => {
                setOverdueOnly((v) => !v)
                setPage(1)
              }}
            >
              Overdue ({summary.overdueAccounts})
            </button>
            <button
              type="button"
              className={nearLimit ? 'chip on' : 'chip'}
              onClick={() => {
                setNearLimit((v) => !v)
                setPage(1)
              }}
            >
              Near / Over Limit ({summary.nearLimitCount})
            </button>
          </div>

          {loading ? (
            <div className="empty mt">Loading Khata accounts…</div>
          ) : !accounts.length ? (
            <div className="empty mt">No Khata accounts match your filters.</div>
          ) : (
            <>
              <div className="table-wrap mt">
                <table>
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Phone</th>
                      <th>Type</th>
                      <th>Branch</th>
                      <th>Credit Limit</th>
                      <th>Outstanding</th>
                      <th>Available</th>
                      <th>Last Tx</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accounts.map((acc) => {
                      const highUtil = acc.creditLimit > 0 && acc.utilizationPct >= 80
                      return (
                        <tr key={acc.id}>
                          <td>
                            <strong>{acc.customerName}</strong>
                            {acc.isOverdue ? (
                              <span className="tag off" style={{ marginLeft: 6 }}>
                                Overdue
                              </span>
                            ) : highUtil ? (
                              <span className="tag" style={{ marginLeft: 6, background: '#fef3c7', color: '#92400e' }}>
                                {acc.utilizationPct}% used
                              </span>
                            ) : null}
                          </td>
                          <td>{acc.phone}</td>
                          <td>{acc.customerType === 'registered' ? 'Registered' : 'Walk-in'}</td>
                          <td>{acc.storeName}</td>
                          <td>{money(acc.creditLimit)}</td>
                          <td>
                            <strong style={{ color: acc.currentBalance > 0 ? '#b91c1c' : undefined }}>
                              {money(acc.currentBalance)}
                            </strong>
                          </td>
                          <td>{money(acc.availableCredit)}</td>
                          <td>{acc.lastTransactionAt ? formatWhen(acc.lastTransactionAt) : '—'}</td>
                          <td>
                            <span className={acc.status === 'active' ? 'tag on' : 'tag off'}>
                              {acc.status === 'active' ? 'Active' : 'Suspended'}
                            </span>
                          </td>
                          <td>
                            <div className="btn-row" style={{ gap: 6 }}>
                              <button type="button" className="btn-soft" onClick={() => void openDetails(acc)}>
                                Ledger
                              </button>
                              <button
                                type="button"
                                className="btn-dark"
                                disabled={acc.currentBalance <= 0}
                                onClick={() => openPaymentModal(acc)}
                              >
                                Recover
                              </button>
                              <button type="button" className="ghost-btn" onClick={() => openControlModal(acc)} aria-label="Manage limit">
                                <SlidersHorizontal size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <div className="block-head mt">
                <span className="sub">
                  Showing {accounts.length} of {totalCount} account(s) · Page {page} of {totalPages}
                </span>
                <div className="btn-row">
                  <button type="button" className="btn-soft" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Prev
                  </button>
                  <button type="button" className="btn-soft" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="card">
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: 8 }}>
            <select
              className="select"
              value={reportType}
              onChange={(e) => setReportType(e.target.value as ReportType)}
              aria-label="Report type"
            >
              <option value="outstanding">Customer Outstanding Report</option>
              <option value="branches">Branch-wise Outstanding Report</option>
              <option value="overdue">Overdue Credit Report</option>
              <option value="recoveries">Payment Recovery Report</option>
              <option value="credit_sales">Credit Sales Report</option>
            </select>
            <input type="date" value={reportFrom} onChange={(e) => setReportFrom(e.target.value)} aria-label="From date" />
            <input type="date" value={reportTo} onChange={(e) => setReportTo(e.target.value)} aria-label="To date" />
            <button type="button" className="btn-dark" onClick={() => downloadCsv(reportType)}>
              <Download size={14} style={{ marginRight: 5, verticalAlign: '-2px' }} />
              Export CSV
            </button>
          </div>

          {reportLoading ? (
            <div className="empty mt">Loading report…</div>
          ) : !reportRows.length ? (
            <div className="empty mt">No records found for this report.</div>
          ) : (
            <div className="table-wrap mt">
              <table>
                <thead>
                  <tr>
                    {reportHeaders.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {reportRows.map((row, idx) => (
                    <tr key={idx}>
                      {reportHeaders.map((h) => (
                        <td key={h}>
                          {h === 'Date' && typeof row[h] === 'string'
                            ? formatWhen(row[h] as string)
                            : typeof row[h] === 'number' &&
                                /^(Credit Limit|Total Credit Limit|Total Outstanding|Outstanding|Overdue|Available|Debit|Credit|Balance After)$/i.test(h)
                              ? money(row[h] as number)
                              : String(row[h] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Create Khata Account Modal */}
      <Modal open={createOpen} title="New Khata / Credit Account" subtitle="One account per customer per pharmacy branch." onClose={() => setCreateOpen(false)}>
        <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={(e) => void submitCreateAccount(e)}>
          {!activeStoreId ? (
            <label className="field">
              Branch
              <select value={createStoreId} onChange={(e) => setCreateStoreId(e.target.value)}>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <div className="btn-row">
            <button type="button" className={createType === 'walk_in' ? 'chip on' : 'chip'} onClick={() => setCreateType('walk_in')}>
              Walk-in Customer
            </button>
            <button type="button" className={createType === 'registered' ? 'chip on' : 'chip'} onClick={() => setCreateType('registered')}>
              Registered Customer
            </button>
          </div>

          {createType === 'registered' ? (
            <>
              <label className="field">
                Search registered customer (name, phone, email, or ID)
                <input
                  value={regSearch}
                  onChange={(e) => void searchRegisteredCustomers(e.target.value)}
                  placeholder="Type name, phone, or ID..."
                />
              </label>
              <div style={{ maxHeight: 150, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 8, padding: 6 }}>
                {regResults.length === 0 ? (
                  <div className="sub">No matching registered customers.</div>
                ) : (
                  regResults.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      disabled={u.alreadyLinked}
                      onClick={() => {
                        setSelectedReg(u)
                        setCPhone(u.phone || '')
                      }}
                      className="ghost-btn"
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '6px 8px',
                        borderRadius: 6,
                        background: selectedReg?.id === u.id ? '#ecfdf5' : undefined,
                        display: 'flex',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span>
                        <strong>{u.name}</strong> ({u.phone || u.email})
                      </span>
                      <span className="sub">{u.alreadyLinked ? 'Already linked' : selectedReg?.id === u.id ? 'Selected' : 'Select'}</span>
                    </button>
                  ))
                )}
              </div>
              <label className="field">
                Phone number
                <input value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder="03xx-xxxxxxx" required />
              </label>
            </>
          ) : (
            <>
              <label className="field">
                Customer name
                <input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Full name" required />
              </label>
              <label className="field">
                Phone number
                <input value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder="03xx-xxxxxxx" required />
              </label>
            </>
          )}

          <div className="form-grid">
            <label className="field">
              Credit limit
              <input type="number" min={0} step="0.01" value={cLimit} onChange={(e) => setCLimit(e.target.value)} required />
            </label>
            <label className="field">
              Due policy days (optional)
              <input type="number" min={1} max={365} value={cDueDays} onChange={(e) => setCDueDays(e.target.value)} placeholder="Leave blank if none" />
            </label>
          </div>
          <label className="field">
            Address (optional)
            <input value={cAddress} onChange={(e) => setCAddress(e.target.value)} placeholder="Street / clinic / area" />
          </label>
          <label className="field">
            Notes (optional)
            <input value={cNotes} onChange={(e) => setCNotes(e.target.value)} placeholder="Reference or guarantor note" />
          </label>

          <div className="modal-actions">
            <button type="button" className="btn-soft" onClick={() => setCreateOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn-dark" disabled={creating}>
              {creating ? 'Creating…' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Account Details & Immutable Ledger Modal */}
      <Modal
        open={detailOpen}
        title={detailAccount ? `Khata Ledger · ${detailAccount.customerName}` : 'Khata Ledger'}
        subtitle={detailAccount ? `${detailAccount.storeName} · ${detailAccount.phone} · ${detailAccount.customerType === 'registered' ? 'Registered' : 'Walk-in'}` : ''}
        onClose={() => setDetailOpen(false)}
      >
        {detailAccount ? (
          <div className="erp-stack" style={{ gap: 12 }}>
            <div className="erp-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }}>
              <div className="card" style={{ padding: 10 }}>
                <div className="sub">Credit Limit</div>
                <strong>{money(detailAccount.creditLimit)}</strong>
              </div>
              <div className="card" style={{ padding: 10 }}>
                <div className="sub">Outstanding</div>
                <strong style={{ color: '#b91c1c' }}>{money(detailAccount.currentBalance)}</strong>
              </div>
              <div className="card" style={{ padding: 10 }}>
                <div className="sub">Available Credit</div>
                <strong style={{ color: '#0f766e' }}>{money(detailAccount.availableCredit)}</strong>
              </div>
            </div>

            <div className="btn-row">
              <button
                type="button"
                className="btn-dark"
                disabled={detailAccount.currentBalance <= 0}
                onClick={() => openPaymentModal(detailAccount)}
              >
                <Banknote size={14} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                Record Payment
              </button>
              <button type="button" className="btn-soft" onClick={() => downloadCsv('ledger', detailAccount.id)}>
                <Download size={14} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                Export Statement CSV
              </button>
            </div>

            {detailLoading ? (
              <div className="empty">Loading ledger…</div>
            ) : !detailEntries.length ? (
              <div className="empty">No transactions recorded on this account yet (Opening balance: {money(0)}).</div>
            ) : (
              <div className="table-wrap" style={{ maxHeight: 320, overflowY: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Reference</th>
                      <th>Debit (+)</th>
                      <th>Credit (-)</th>
                      <th>Balance</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailEntries.map((e) => (
                      <tr key={e.id}>
                        <td>{formatWhen(e.occurredAt)}</td>
                        <td>{e.entryType.replace('_', ' ')}</td>
                        <td>{e.receiptNumber || e.orderNumber || e.reference || '—'}</td>
                        <td>{e.debit > 0 ? money(e.debit) : '—'}</td>
                        <td style={{ color: '#0f766e' }}>{e.credit > 0 ? money(e.credit) : '—'}</td>
                        <td>
                          <strong>{money(e.balanceAfter)}</strong>
                        </td>
                        <td>{e.notes || e.paymentMethod || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Payment Recovery Modal */}
      <Modal
        open={payOpen}
        title="Record Khata Payment"
        subtitle={payAccount ? `${payAccount.customerName} · Outstanding: ${money(payAccount.currentBalance)}` : ''}
        onClose={() => setPayOpen(false)}
      >
        {payAccount ? (
          <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={(e) => void submitPayment(e)}>
            <div className="btn-row">
              <button type="button" className="chip" onClick={() => setPayAmount(String(payAccount.currentBalance))}>
                Full Balance ({money(payAccount.currentBalance)})
              </button>
            </div>
            <div className="form-grid">
              <label className="field">
                Amount
                <input
                  type="number"
                  step="0.01"
                  min={0.01}
                  max={payAccount.currentBalance}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  required
                />
              </label>
              <label className="field">
                Payment method
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}>
                  <option value="Cash">Cash (links to active CashShift)</option>
                  <option value="Bank">Bank Transfer</option>
                  <option value="Card">Card</option>
                  <option value="JazzCash">JazzCash</option>
                  <option value="Easypaisa">Easypaisa</option>
                </select>
              </label>
            </div>
            <div className="form-grid">
              <label className="field">
                Payment date
                <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} required />
              </label>
              <label className="field">
                Reference number
                <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Slip / txn ref" />
              </label>
            </div>
            <label className="field">
              Notes
              <input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} placeholder="Optional payment note" />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn-soft" onClick={() => setPayOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn-dark" disabled={paying}>
                {paying ? 'Recording…' : 'Record Payment'}
              </button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Credit Limits & Account Controls Modal */}
      <Modal
        open={ctrlOpen}
        title="Credit Limit & Account Controls"
        subtitle={ctrlAccount ? `${ctrlAccount.customerName} (${ctrlAccount.storeName})` : ''}
        onClose={() => setCtrlOpen(false)}
      >
        {ctrlAccount ? (
          <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={(e) => void submitControl(e)}>
            <label className="field">
              Approved Credit Limit
              <input type="number" min={0} step="0.01" value={ctrlLimit} onChange={(e) => setCtrlLimit(e.target.value)} required />
            </label>
            <label className="field">
              Due Policy Days (optional)
              <input type="number" min={1} max={365} value={ctrlDueDays} onChange={(e) => setCtrlDueDays(e.target.value)} placeholder="Blank = no fixed due date" />
            </label>
            <label className="field">
              Account Status
              <select value={ctrlStatus} onChange={(e) => setCtrlStatus(e.target.value as 'active' | 'suspended')}>
                <option value="active">Active (Credit sales allowed)</option>
                <option value="suspended">Suspended (Block new credit sales)</option>
              </select>
            </label>
            {ctrlStatus === 'suspended' ? (
              <div className="sub" style={{ color: '#b91c1c', display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldAlert size={14} /> Suspending blocks new POS credit sales while preserving full ledger history.
              </div>
            ) : (
              <div className="sub" style={{ color: '#0f766e', display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={14} /> Active accounts can purchase up to their available credit limit.
              </div>
            )}
            {Number(ctrlLimit) < ctrlAccount.currentBalance ? (
              <div className="sub" style={{ color: '#92400e', display: 'flex', alignItems: 'center', gap: 6 }}>
                <AlertTriangle size={14} /> Limit is below current balance ({money(ctrlAccount.currentBalance)}); new credit sales will be blocked until balance drops.
              </div>
            ) : null}
            <div className="modal-actions">
              <button type="button" className="btn-soft" onClick={() => setCtrlOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn-dark" disabled={ctrlSaving}>
                {ctrlSaving ? 'Saving…' : 'Save Controls'}
              </button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  )
}
