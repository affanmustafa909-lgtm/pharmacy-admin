import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeftRight,
  Banknote,
  BookOpen,
  Building2,
  Download,
  Landmark,
  Layers,
  Plus,
  Receipt,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { Modal } from '../components/Modal'
import { useDashboard } from '../context/DashboardContext'
import { formatWhen, money } from '../lib/format'
import { apiFetch } from '../services/http'

export type FinanceTab =
  | 'hub'
  | 'accounts'
  | 'cash'
  | 'bank'
  | 'receivables'
  | 'payables'
  | 'expenses'
  | 'journals'
  | 'statements'
  | 'valuation'

type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense'

interface AccountRow {
  id: string
  code: string
  name: string
  type: AccountType
  parentId: string | null
  parentName: string | null
  description: string
  isSystem: boolean
  active: boolean
  txCount: number
  debitTotal: number
  creditTotal: number
  balance: number
}

interface JournalLineRow {
  id?: string
  accountId: string
  accountCode?: string
  accountName?: string
  debit: number
  credit: number
  memo: string
}

interface JournalRow {
  id: string
  entryNumber: string
  voucherType: string
  status: 'posted' | 'reversed'
  entryDate: string
  reference: string
  description: string
  reversedEntryId: string | null
  totalDebit: number
  totalCredit: number
  lines: JournalLineRow[]
}

function reqId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}


function FinancialIntelligencePanel({
  finIntel,
  intelDays,
  onDaysChange,
}: {
  finIntel: {
    summary: {
      orderRevenue: number
      expensesTotal: number
      supplierPaymentsTotal: number
      cashInflow: number
      cashOutflow: number
      netCashFlow: number
      receivablesOpen: number
      payablesOpen: number
      codCollected: number
      codReconciled: number
      codPendingReconciliation: number
      recordedCogs: number
      recordedGrossProfit: number | null
      cogsAvailable: boolean
    }
    cashFlowTrend: Array<{ date: string; inflow: number; outflow: number; net: number }>
    paymentBreakdown: Array<{ method: string; count: number; total: number; paidTotal: number; unpaidTotal: number }>
    branchPerformance: Array<{
      storeId: string
      storeCode: string
      storeName: string
      revenue: number
      expenses: number
      netContribution: number
      unpaidOrders: number
      codPending: number
    }>
  }
  intelDays: 7 | 30 | 90
  onDaysChange: (days: 7 | 30 | 90) => void
}) {
  return (
    <div className="card">
      <div className="block-head" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2>Financial Intelligence ({intelDays}D)</h2>
          <p className="sub">Real cash flow, COD reconciliation, payment mix, and branch contribution.</p>
        </div>
        <div className="btn-row">
          {([7, 30, 90] as const).map((d) => (
            <button
              key={d}
              type="button"
              className={intelDays === d ? 'chip is-on' : 'chip'}
              onClick={() => onDaysChange(d)}
            >
              {d}D
            </button>
          ))}
        </div>
      </div>

      <div className="erp-kpi-grid mt">
        <div className="erp-kpi-card">
          <span className="erp-kpi-label">Cash Inflow ({intelDays}D)</span>
          <div className="erp-kpi-val">{money(finIntel.summary.cashInflow)}</div>
          <span className="erp-kpi-hint">Paid order receipts</span>
        </div>
        <div className="erp-kpi-card">
          <span className="erp-kpi-label">Cash Outflow ({intelDays}D)</span>
          <div className="erp-kpi-val">{money(finIntel.summary.cashOutflow)}</div>
          <span className="erp-kpi-hint">Expenses + supplier payments</span>
        </div>
        <div className="erp-kpi-card">
          <span className="erp-kpi-label">Net Cash Flow</span>
          <div className="erp-kpi-val">{money(finIntel.summary.netCashFlow)}</div>
        </div>
        <div className="erp-kpi-card">
          <span className="erp-kpi-label">Receivables Open</span>
          <div className="erp-kpi-val">{money(finIntel.summary.receivablesOpen)}</div>
          <span className="erp-kpi-hint">Unpaid order balances</span>
        </div>
        <div className="erp-kpi-card">
          <span className="erp-kpi-label">Payables Open</span>
          <div className="erp-kpi-val">{money(finIntel.summary.payablesOpen)}</div>
          <span className="erp-kpi-hint">Supplier invoices outstanding</span>
        </div>
        <div className="erp-kpi-card">
          <span className="erp-kpi-label">COD Reconciled</span>
          <div className="erp-kpi-val">{money(finIntel.summary.codReconciled)}</div>
          <span className="erp-kpi-hint">Pending: {money(finIntel.summary.codPendingReconciliation)}</span>
        </div>
        <div className="erp-kpi-card">
          <span className="erp-kpi-label">Gross Profit (COGS)</span>
          <div className="erp-kpi-val">
            {finIntel.summary.cogsAvailable && finIntel.summary.recordedGrossProfit !== null
              ? money(finIntel.summary.recordedGrossProfit)
              : 'Not recorded'}
          </div>
          <span className="erp-kpi-hint">
            {finIntel.summary.cogsAvailable
              ? `COGS: ${money(finIntel.summary.recordedCogs)}`
              : 'COGS not posted yet (revenue not shown as profit)'}
          </span>
        </div>
      </div>

      <div className="mt">
        <h3>Cash Flow Trend</h3>
        {finIntel.cashFlowTrend.length === 0 ? (
          <div className="empty mt">No cash-flow days in this window.</div>
        ) : (
          <div className="table-wrap table-static mt">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Inflow</th>
                  <th>Outflow</th>
                  <th>Net</th>
                </tr>
              </thead>
              <tbody>
                {finIntel.cashFlowTrend.map((row) => (
                  <tr key={row.date}>
                    <td>{row.date}</td>
                    <td>{money(row.inflow)}</td>
                    <td>{money(row.outflow)}</td>
                    <td><strong>{money(row.net)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid-2 mt">
        <div>
          <h3>Payment Method Breakdown</h3>
          {finIntel.paymentBreakdown.length === 0 ? (
            <div className="empty mt">No orders in this window.</div>
          ) : (
            <div className="mt" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {finIntel.paymentBreakdown.map((pm) => {
                const pct = finIntel.summary.orderRevenue > 0
                  ? Math.round((pm.total / finIntel.summary.orderRevenue) * 100)
                  : 0
                return (
                  <div key={pm.method}>
                    <div className="limit-top">
                      <span>{pm.method} ({pm.count})</span>
                      <strong>{money(pm.total)} · Paid {money(pm.paidTotal)}</strong>
                    </div>
                    <div className="track">
                      <span style={{ width: `${Math.max(4, pct)}%`, background: 'var(--teal)' }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div>
          <h3>Branch Financial Performance</h3>
          <div className="table-wrap table-static mt">
            <table>
              <thead>
                <tr>
                  <th>Branch</th>
                  <th>Revenue</th>
                  <th>Expenses</th>
                  <th>Net</th>
                  <th>Unpaid</th>
                </tr>
              </thead>
              <tbody>
                {finIntel.branchPerformance.map((bp) => (
                  <tr key={bp.storeId}>
                    <td><strong>{bp.storeCode}</strong></td>
                    <td>{money(bp.revenue)}</td>
                    <td>{money(bp.expenses)}</td>
                    <td><strong>{money(bp.netContribution)}</strong></td>
                    <td>{bp.unpaidOrders}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}

export function FinanceWorkspace({ defaultTab }: { defaultTab: FinanceTab }) {
  const { snapshot, activeStoreId, go, notify } = useDashboard()
  const stores = snapshot?.pharmacies ?? []
  const [storeId, setStoreId] = useState(activeStoreId || stores[0]?.id || '')
  const effectiveStoreId = activeStoreId || storeId || stores[0]?.id || ''

  const [tab, setTab] = useState<FinanceTab>(defaultTab)
  useEffect(() => {
    setTab(defaultTab)
  }, [defaultTab])

  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [intelDays, setIntelDays] = useState<7 | 30 | 90>(30)
  const [finIntel, setFinIntel] = useState<{
    summary: {
      orderRevenue: number
      expensesTotal: number
      supplierPaymentsTotal: number
      cashInflow: number
      cashOutflow: number
      netCashFlow: number
      receivablesOpen: number
      payablesOpen: number
      codCollected: number
      codReconciled: number
      codPendingReconciliation: number
      recordedCogs: number
      recordedGrossProfit: number | null
      cogsAvailable: boolean
    }
    cashFlowTrend: Array<{ date: string; inflow: number; outflow: number; net: number }>
    paymentBreakdown: Array<{ method: string; count: number; total: number; paidTotal: number; unpaidTotal: number }>
    branchPerformance: Array<{
      storeId: string
      storeCode: string
      storeName: string
      revenue: number
      expenses: number
      netContribution: number
      unpaidOrders: number
      codPending: number
    }>
  } | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Fetch for Hub/Cash/Bank tabs that reuse the same intelligence panel.
    if (tab !== 'hub' && tab !== 'cash' && tab !== 'bank') return
    let cancelled = false
    const params = new URLSearchParams({ days: String(intelDays) })
    if (effectiveStoreId) params.set('storeId', effectiveStoreId)
    apiFetch(`/admin/erp/intelligence/finance?${params.toString()}`)
      .then((res) => {
        if (!cancelled) setFinIntel(res as typeof finIntel)
      })
      .catch(() => {
        if (!cancelled) setFinIntel(null)
      })
    return () => {
      cancelled = true
    }
  }, [effectiveStoreId, intelDays, tab])

  // Hub state
  const [hubData, setHubData] = useState<{
    summary: {
      cashBalance: number
      bankBalance: number
      receivablesBalance: number
      payablesBalance: number
      revenueTotal: number
      expenseTotal: number
      netProfit: number
      totalDebit: number
      totalCredit: number
    }
    recentJournals: JournalRow[]
  } | null>(null)

  // Chart of Accounts state
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [accTypeFilter, setAccTypeFilter] = useState<'' | AccountType>('')
  const [accQuery, setAccQuery] = useState('')
  const [accModalOpen, setAccModalOpen] = useState(false)
  const [newAccCode, setNewAccCode] = useState('')
  const [newAccName, setNewAccName] = useState('')
  const [newAccType, setNewAccType] = useState<AccountType>('expense')
  const [newAccParent, setNewAccParent] = useState('')
  const [newAccDesc, setNewAccDesc] = useState('')
  const [ledgerModalAcc, setLedgerModalAcc] = useState<AccountRow | null>(null)
  const [ledgerRows, setLedgerRows] = useState<Array<{
    id: string
    entryNumber: string
    entryDate: string
    description: string
    debit: number
    credit: number
    balanceAfter: number
  }>>([])
  const [ledgerBalances, setLedgerBalances] = useState({ openingBalance: 0, closingBalance: 0 })

  // Cash state
  const [cashData, setCashData] = useState<{
    currentBalance: number
    periodInflows: number
    periodOutflows: number
    counterAccounts: Array<{ id: string; code: string; name: string; type: string }>
    transactions: Array<{
      id: string
      entryNumber: string
      voucherType: string
      entryDate: string
      reference: string
      description: string
      inflow: number
      outflow: number
    }>
    shifts: Array<{
      id: string
      status: string
      openingCash: number
      cashSales: number
      refundsTotal: number
      expectedCash: number
      countedCash: number | null
      variance: number | null
      openedAt: string
    }>
  } | null>(null)
  const [cashModalOpen, setCashModalOpen] = useState(false)
  const [cashKind, setCashKind] = useState<'receipt' | 'payment' | 'adjustment_in' | 'adjustment_out'>('receipt')
  const [cashCounterId, setCashCounterId] = useState('')
  const [cashAmount, setCashAmount] = useState('')
  const [cashRef, setCashRef] = useState('')
  const [cashDesc, setCashDesc] = useState('')

  // Bank state
  const [bankData, setBankData] = useState<{
    accounts: Array<{
      id: string
      glCode: string
      bankName: string
      accountTitle: string
      accountNumber: string
      openingBalance: number
      currentBalance: number
    }>
    transactions: Array<{
      id: string
      bankLabel: string
      txType: string
      amount: number
      txDate: string
      reference: string
      description: string
      reconcileStatus: 'unmatched' | 'matched' | 'reconciled'
    }>
  } | null>(null)
  const [bankAddOpen, setBankAddOpen] = useState(false)
  const [bName, setBName] = useState('')
  const [bTitle, setBTitle] = useState('')
  const [bNumber, setBNumber] = useState('')
  const [bOpening, setBOpening] = useState('0')
  const [bankTxOpen, setBankTxOpen] = useState(false)
  const [bTxType, setBTxType] = useState<'deposit' | 'withdrawal' | 'transfer'>('deposit')
  const [bTxSrc, setBTxSrc] = useState('')
  const [bTxDest, setBTxDest] = useState('')
  const [bTxAmt, setBTxAmt] = useState('')
  const [bTxRef, setBTxRef] = useState('')
  const [bTxDesc, setBTxDesc] = useState('')

  // Receivables & Payables state
  const [receivablesData, setReceivablesData] = useState<{
    glBalance: number
    totalReceivables: number
    accounts: Array<{
      id: string
      customerName: string
      phone: string
      customerType: string
      creditLimit: number
      currentBalance: number
      status: string
    }>
  } | null>(null)
  const [payablesData, setPayablesData] = useState<{
    glBalance: number
    totalPayable: number
    invoices: Array<{
      id: string
      number: string
      status: string
      supplierName: string
      total: number
      paid: number
      balance: number
      createdAt: string
    }>
  } | null>(null)

  // Expenses state
  const [expenseData, setExpenseData] = useState<{
    totalPaid: number
    categories: Array<{ id: string; name: string }>
    expenseAccounts: Array<{ id: string; code: string; name: string }>
    banks: Array<{ id: string; bankName: string; accountNumber: string }>
    items: Array<{
      id: string
      expenseNumber: string
      categoryName: string
      accountLabel: string
      paymentSource: string
      amount: number
      expenseDate: string
      reference: string
      description: string
      status: string
    }>
  } | null>(null)
  const [expModalOpen, setExpModalOpen] = useState(false)
  const [expCatId, setExpCatId] = useState('')
  const [expAccId, setExpAccId] = useState('')
  const [expSource, setExpSource] = useState<'Cash' | 'Bank'>('Cash')
  const [expBankId, setExpBankId] = useState('')
  const [expAmt, setExpAmt] = useState('')
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [expRef, setExpRef] = useState('')
  const [expDesc, setExpDesc] = useState('')
  const [expPayNow, setExpPayNow] = useState(true)

  // Journals state
  const [journalsData, setJournalsData] = useState<{
    items: JournalRow[]
    pagination: { page: number; totalPages: number; total: number }
  } | null>(null)
  const [jPage, setJPage] = useState(1)
  const [jVoucherFilter, setJVoucherFilter] = useState('all')
  const [jQuery, setJQuery] = useState('')
  const [jModalOpen, setJModalOpen] = useState(false)
  const [jType, setJType] = useState<'journal' | 'payment' | 'receipt' | 'contra'>('journal')
  const [jDate, setJDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [jRef, setJRef] = useState('')
  const [jDesc, setJDesc] = useState('')
  const [jLines, setJLines] = useState<Array<{ accountId: string; debit: string; credit: string; memo: string }>>([
    { accountId: '', debit: '', credit: '', memo: '' },
    { accountId: '', debit: '', credit: '', memo: '' },
  ])
  const [reverseTarget, setReverseTarget] = useState<JournalRow | null>(null)
  const [reverseReason, setReverseReason] = useState('')

  // Statements state
  const [stmtTab, setStmtTab] = useState<'trial_balance' | 'profit_loss' | 'balance_sheet'>('trial_balance')
  const [stmtData, setStmtData] = useState<{
    trialBalance: {
      rows: Array<{ id: string; code: string; name: string; type: string; debitBalance: number; creditBalance: number }>
      totalDebitBalance: number
      totalCreditBalance: number
      balanced: boolean
    }
    profitLoss: {
      revenues: Array<{ id: string; code: string; name: string; netBalance: number }>
      cogs?: number
      grossProfit?: number
      grossMarginPct?: number
      operatingExpenses?: Array<{ id: string; code: string; name: string; netBalance: number }>
      expenses: Array<{ id: string; code: string; name: string; netBalance: number }>
      totalRevenue: number
      totalOperatingExpenses?: number
      totalExpenses: number
      netProfit: number
    }
    balanceSheet: {
      assets: Array<{ id: string; code: string; name: string; netBalance: number }>
      liabilities: Array<{ id: string; code: string; name: string; netBalance: number }>
      equity: Array<{ id: string; code: string; name: string; netBalance: number }>
      retainedEarnings: number
      totalAssets: number
      totalLiabilities: number
      totalEquity: number
      totalLiabilitiesAndEquity: number
      balanced: boolean
    }
  } | null>(null)

  const [valData, setValData] = useState<{
    glInventoryBalance: number
    totalBatchCostValue: number
    totalInventoryCostValue: number
    totalRetailValue: number
    potentialGrossMargin: number
    batches: Array<{
      id: string
      productName: string
      sku: string
      batchNumber: string
      expiry: string
      quantity: number
      unitCost: number
      totalCost: number
      retailValue: number
    }>
    products: Array<{
      id: string
      name: string
      sku: string
      stock: number
      costPrice: number
      price: number
      totalCostValue: number
      retailValue: number
      marginPct: number
    }>
  } | null>(null)

  const [busy, setBusy] = useState(false)

  const qsRange = useMemo(() => {
    const p = new URLSearchParams()
    if (effectiveStoreId) p.set('storeId', effectiveStoreId)
    if (from) p.set('from', from)
    if (to) p.set('to', to)
    return p
  }, [effectiveStoreId, from, to])

  const loadTab = useCallback(async () => {
    if (!effectiveStoreId) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      if (tab === 'hub') {
        const res = await apiFetch(`/admin/erp/accounting/hub?${qsRange}`)
        setHubData(res as typeof hubData)
      } else if (tab === 'accounts') {
        const p = new URLSearchParams({ storeId: effectiveStoreId })
        if (accTypeFilter) p.set('type', accTypeFilter)
        if (accQuery.trim()) p.set('q', accQuery.trim())
        const res = (await apiFetch(`/admin/erp/accounting/accounts?${p}`)) as { items: AccountRow[] }
        setAccounts(res.items)
      } else if (tab === 'cash') {
        const res = await apiFetch(`/admin/erp/accounting/cash?${qsRange}`)
        const d = res as NonNullable<typeof cashData>
        setCashData(d)
        if (!cashCounterId && d.counterAccounts.length) setCashCounterId(d.counterAccounts[0].id)
      } else if (tab === 'bank') {
        const res = (await apiFetch(`/admin/erp/accounting/banks?storeId=${encodeURIComponent(effectiveStoreId)}`)) as NonNullable<typeof bankData>
        setBankData(res)
        if (!bTxSrc && res.accounts.length) setBTxSrc(res.accounts[0].id)
      } else if (tab === 'receivables') {
        const res = await apiFetch(`/admin/erp/accounting/receivables?storeId=${encodeURIComponent(effectiveStoreId)}`)
        setReceivablesData(res as typeof receivablesData)
      } else if (tab === 'payables') {
        const res = await apiFetch(`/admin/erp/accounting/payables?storeId=${encodeURIComponent(effectiveStoreId)}`)
        setPayablesData(res as typeof payablesData)
      } else if (tab === 'expenses') {
        const res = (await apiFetch(`/admin/erp/accounting/expenses?${qsRange}`)) as NonNullable<typeof expenseData>
        setExpenseData(res)
        if (!expCatId && res.categories.length) setExpCatId(res.categories[0].id)
        if (!expAccId && res.expenseAccounts.length) setExpAccId(res.expenseAccounts[0].id)
      } else if (tab === 'journals') {
        const p = new URLSearchParams(qsRange)
        p.set('page', String(jPage))
        if (jVoucherFilter !== 'all') p.set('voucherType', jVoucherFilter)
        if (jQuery.trim()) p.set('q', jQuery.trim())
        const [jRes, aRes] = await Promise.all([
          apiFetch(`/admin/erp/accounting/journals?${p}`),
          apiFetch(`/admin/erp/accounting/accounts?storeId=${encodeURIComponent(effectiveStoreId)}`),
        ])
        setJournalsData(jRes as typeof journalsData)
        setAccounts((aRes as { items: AccountRow[] }).items)
      } else if (tab === 'statements') {
        const res = await apiFetch(`/admin/erp/accounting/statements?${qsRange}`)
        setStmtData(res as typeof stmtData)
      } else if (tab === 'valuation') {
        const res = await apiFetch(`/admin/erp/accounting/valuation?storeId=${encodeURIComponent(effectiveStoreId)}`)
        setValData(res as typeof valData)
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load Finance data')
    } finally {
      setLoading(false)
    }
  }, [effectiveStoreId, tab, qsRange, accTypeFilter, accQuery, jPage, jVoucherFilter, jQuery, cashCounterId, bTxSrc, expCatId, expAccId, notify])

  useEffect(() => {
    void loadTab()
  }, [loadTab])

  async function openAccountLedger(acc: AccountRow) {
    setLedgerModalAcc(acc)
    setLedgerRows([])
    try {
      const p = new URLSearchParams()
      if (from) p.set('from', from)
      if (to) p.set('to', to)
      const res = (await apiFetch(`/admin/erp/accounting/accounts/${encodeURIComponent(acc.id)}/ledger?${p}`)) as {
        openingBalance: number
        closingBalance: number
        rows: typeof ledgerRows
      }
      setLedgerRows(res.rows)
      setLedgerBalances({ openingBalance: res.openingBalance, closingBalance: res.closingBalance })
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load account ledger')
    }
  }

  async function createAccount(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch('/admin/erp/accounting/accounts', {
        method: 'POST',
        body: JSON.stringify({
          storeId: effectiveStoreId,
          code: newAccCode.trim(),
          name: newAccName.trim(),
          type: newAccType,
          parentId: newAccParent || null,
          description: newAccDesc.trim(),
        }),
      })
      notify('Account created')
      setAccModalOpen(false)
      setNewAccCode('')
      setNewAccName('')
      setNewAccDesc('')
      await loadTab()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create account')
    } finally {
      setBusy(false)
    }
  }

  async function deleteAccount(acc: AccountRow) {
    if (!window.confirm(`Delete account ${acc.code} · ${acc.name}?`)) return
    try {
      await apiFetch(`/admin/erp/accounting/accounts/${encodeURIComponent(acc.id)}`, { method: 'DELETE' })
      notify('Account deleted')
      await loadTab()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Cannot delete account')
    }
  }

  async function submitCashTx(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch('/admin/erp/accounting/cash/transactions', {
        method: 'POST',
        body: JSON.stringify({
          storeId: effectiveStoreId,
          kind: cashKind,
          counterAccountId: cashCounterId,
          amount: Number(cashAmount),
          reference: cashRef.trim(),
          description: cashDesc.trim(),
          requestId: reqId('cash'),
        }),
      })
      notify('Cash transaction posted')
      setCashModalOpen(false)
      setCashAmount('')
      setCashRef('')
      setCashDesc('')
      await loadTab()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not post cash transaction')
    } finally {
      setBusy(false)
    }
  }

  async function submitBankCreate(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch('/admin/erp/accounting/banks', {
        method: 'POST',
        body: JSON.stringify({
          storeId: effectiveStoreId,
          bankName: bName.trim(),
          accountTitle: bTitle.trim(),
          accountNumber: bNumber.trim(),
          openingBalance: Number(bOpening) || 0,
        }),
      })
      notify('Bank account added')
      setBankAddOpen(false)
      setBName('')
      setBTitle('')
      setBNumber('')
      setBOpening('0')
      await loadTab()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not add bank account')
    } finally {
      setBusy(false)
    }
  }

  async function submitBankTx(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch('/admin/erp/accounting/banks/transactions', {
        method: 'POST',
        body: JSON.stringify({
          storeId: effectiveStoreId,
          bankAccountId: bTxSrc,
          targetBankAccountId: bTxType === 'transfer' ? bTxDest : undefined,
          txType: bTxType,
          amount: Number(bTxAmt),
          reference: bTxRef.trim(),
          description: bTxDesc.trim(),
          requestId: reqId('btx'),
        }),
      })
      notify('Bank transaction posted')
      setBankTxOpen(false)
      setBTxAmt('')
      setBTxRef('')
      setBTxDesc('')
      await loadTab()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not post bank transaction')
    } finally {
      setBusy(false)
    }
  }

  async function setReconcile(id: string, status: 'unmatched' | 'matched' | 'reconciled') {
    try {
      await apiFetch(`/admin/erp/accounting/banks/transactions/${encodeURIComponent(id)}/reconcile`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      notify(`Marked ${status}`)
      await loadTab()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update reconciliation')
    }
  }

  async function submitExpense(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch('/admin/erp/accounting/expenses', {
        method: 'POST',
        body: JSON.stringify({
          storeId: effectiveStoreId,
          categoryId: expCatId,
          accountId: expAccId,
          paymentSource: expSource,
          bankAccountId: expSource === 'Bank' ? expBankId || null : null,
          amount: Number(expAmt),
          expenseDate: expDate,
          reference: expRef.trim(),
          description: expDesc.trim(),
          payNow: expPayNow,
          requestId: reqId('exp'),
        }),
      })
      notify('Expense recorded')
      setExpModalOpen(false)
      setExpAmt('')
      setExpRef('')
      setExpDesc('')
      await loadTab()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not record expense')
    } finally {
      setBusy(false)
    }
  }

  async function updateExpenseStatus(id: string, status: 'approved' | 'paid' | 'rejected') {
    try {
      await apiFetch(`/admin/erp/accounting/expenses/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      notify(`Expense ${status}`)
      await loadTab()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update expense')
    }
  }

  const jDebitSum = useMemo(() => jLines.reduce((s, l) => s + (Number(l.debit) || 0), 0), [jLines])
  const jCreditSum = useMemo(() => jLines.reduce((s, l) => s + (Number(l.credit) || 0), 0), [jLines])
  const jBalanced = jDebitSum > 0 && Math.abs(jDebitSum - jCreditSum) < 0.005

  async function submitJournal(e: React.FormEvent) {
    e.preventDefault()
    if (!jBalanced) {
      notify('Total debit must equal total credit')
      return
    }
    setBusy(true)
    try {
      await apiFetch('/admin/erp/accounting/journals', {
        method: 'POST',
        body: JSON.stringify({
          storeId: effectiveStoreId,
          voucherType: jType,
          entryDate: jDate,
          reference: jRef.trim(),
          description: jDesc.trim(),
          requestId: reqId('jrn'),
          lines: jLines
            .filter((l) => l.accountId && ((Number(l.debit) || 0) > 0 || (Number(l.credit) || 0) > 0))
            .map((l) => ({
              accountId: l.accountId,
              debit: Number(l.debit) || 0,
              credit: Number(l.credit) || 0,
              memo: l.memo.trim(),
            })),
        }),
      })
      notify('Voucher posted')
      setJModalOpen(false)
      setJRef('')
      setJDesc('')
      setJLines([
        { accountId: '', debit: '', credit: '', memo: '' },
        { accountId: '', debit: '', credit: '', memo: '' },
      ])
      await loadTab()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not post voucher')
    } finally {
      setBusy(false)
    }
  }

  async function confirmReverse(e: React.FormEvent) {
    e.preventDefault()
    if (!reverseTarget) return
    setBusy(true)
    try {
      await apiFetch(`/admin/erp/accounting/journals/${encodeURIComponent(reverseTarget.id)}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason: reverseReason.trim() }),
      })
      notify(`Reversed ${reverseTarget.entryNumber}`)
      setReverseTarget(null)
      setReverseReason('')
      await loadTab()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not reverse entry')
    } finally {
      setBusy(false)
    }
  }

  function exportStatementCsv() {
    if (!stmtData) return
    let rows: string[][] = []
    if (stmtTab === 'trial_balance') {
      rows = [
        ['Code', 'Account', 'Type', 'Debit Balance', 'Credit Balance'],
        ...stmtData.trialBalance.rows.map((r) => [r.code, r.name, r.type, String(r.debitBalance), String(r.creditBalance)]),
      ]
    } else if (stmtTab === 'profit_loss') {
      rows = [
        ['Section', 'Code', 'Account', 'Amount'],
        ...stmtData.profitLoss.revenues.map((r) => ['Revenue', r.code, r.name, String(r.netBalance)]),
        ...stmtData.profitLoss.expenses.map((r) => ['Expense', r.code, r.name, String(r.netBalance)]),
        ['Net Profit', '', '', String(stmtData.profitLoss.netProfit)],
      ]
    } else {
      rows = [
        ['Section', 'Code', 'Account', 'Balance'],
        ...stmtData.balanceSheet.assets.map((r) => ['Asset', r.code, r.name, String(r.netBalance)]),
        ...stmtData.balanceSheet.liabilities.map((r) => ['Liability', r.code, r.name, String(r.netBalance)]),
        ...stmtData.balanceSheet.equity.map((r) => ['Equity', r.code, r.name, String(r.netBalance)]),
        ['Retained Earnings', '', 'Current Period Net Profit', String(stmtData.balanceSheet.retainedEarnings)],
      ]
    }
    const csv = rows.map((r) => r.map((c) => JSON.stringify(c)).join(',')).join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `hera-${stmtTab}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  const tabs: Array<{ id: FinanceTab; label: string }> = [
    { id: 'hub', label: 'Accounting Hub' },
    { id: 'accounts', label: 'Chart of Accounts' },
    { id: 'cash', label: 'Cash' },
    { id: 'bank', label: 'Bank' },
    { id: 'receivables', label: 'Receivables' },
    { id: 'payables', label: 'Payables' },
    { id: 'expenses', label: 'Expenses' },
    { id: 'journals', label: 'Journal / Vouchers' },
    { id: 'statements', label: 'P&L / TB / BS' },
    { id: 'valuation', label: 'Inventory Valuation' },
  ]

  return (
    <div className="erp-stack">
      <div className="erp-page-head">
        <div>
          <h1 className="erp-h1">Finance &amp; Accounts</h1>
          <p className="erp-sub">
            Double-entry general ledger, cash &amp; bank management, receivables, payables, expenses &amp; financial statements.
          </p>
        </div>
        <div className="btn-row" style={{ flexWrap: 'wrap' }}>
          {!activeStoreId ? (
            <select className="select" value={effectiveStoreId} onChange={(e) => setStoreId(e.target.value)} aria-label="Branch">
              {stores.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          ) : null}
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        </div>
      </div>

      <div className="hub-tabs" role="tablist" aria-label="Finance modules">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'chip on' : 'chip'}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card"><div className="empty">Loading financial records…</div></div>
      ) : null}

      {/* A. ACCOUNTING HUB */}
      {!loading && tab === 'hub' && hubData ? (
        <>
          <div className="erp-kpi-grid">
            <div className="card"><div className="sub">Cash on Hand</div><div style={{ fontSize: 20, fontWeight: 800 }}>{money(hubData.summary.cashBalance)}</div></div>
            <div className="card"><div className="sub">Bank Balances</div><div style={{ fontSize: 20, fontWeight: 800 }}>{money(hubData.summary.bankBalance)}</div></div>
            <div className="card"><div className="sub">Receivables (Khata)</div><div style={{ fontSize: 20, fontWeight: 800 }}>{money(hubData.summary.receivablesBalance)}</div></div>
            <div className="card"><div className="sub">Payables (Suppliers)</div><div style={{ fontSize: 20, fontWeight: 800 }}>{money(hubData.summary.payablesBalance)}</div></div>
            <div className="card"><div className="sub">Net Profit</div><div style={{ fontSize: 20, fontWeight: 800, color: hubData.summary.netProfit >= 0 ? '#0f766e' : '#b91c1c' }}>{money(hubData.summary.netProfit)}</div></div>
          </div>

          <div className="card">
            <div className="block-head">
              <h2><Layers size={16} style={{ marginRight: 6, verticalAlign: '-2px' }} />Recent General Ledger Postings</h2>
              <span className="sub">Total Debits: {money(hubData.summary.totalDebit)} · Total Credits: {money(hubData.summary.totalCredit)}</span>
            </div>
            {!hubData.recentJournals.length ? (
              <div className="empty mt">No posted journal entries yet.</div>
            ) : (
              <div className="table-wrap mt">
                <table>
                  <thead><tr><th>Entry #</th><th>Date</th><th>Type</th><th>Reference</th><th>Description</th><th>Amount</th><th>Status</th></tr></thead>
                  <tbody>
                    {hubData.recentJournals.map((j) => (
                      <tr key={j.id}>
                        <td><strong>{j.entryNumber}</strong></td>
                        <td>{formatWhen(j.entryDate)}</td>
                        <td>{j.voucherType.replace(/_/g, ' ')}</td>
                        <td>{j.reference || '—'}</td>
                        <td>{j.description}</td>
                        <td><strong>{money(j.totalDebit)}</strong></td>
                        <td><span className={j.status === 'posted' ? 'tag on' : 'tag off'}>{j.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {finIntel ? (
            <FinancialIntelligencePanel finIntel={finIntel} intelDays={intelDays} onDaysChange={setIntelDays} />
          ) : null}
        </>
      ) : null}

      {/* B. CHART OF ACCOUNTS */}
      {!loading && tab === 'accounts' ? (
        <div className="card">
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: 8 }}>
            <input value={accQuery} onChange={(e) => setAccQuery(e.target.value)} placeholder="Search code or account name..." />
            <select className="select" value={accTypeFilter} onChange={(e) => setAccTypeFilter(e.target.value as '' | AccountType)}>
              <option value="">All types</option>
              <option value="asset">Assets</option>
              <option value="liability">Liabilities</option>
              <option value="equity">Equity</option>
              <option value="revenue">Income / Revenue</option>
              <option value="expense">Expenses</option>
            </select>
            <button type="button" className="btn-dark" onClick={() => setAccModalOpen(true)}>
              <Plus size={14} /> New Account
            </button>
          </div>
          <div className="table-wrap mt">
            <table>
              <thead><tr><th>Code</th><th>Account Name</th><th>Type</th><th>Parent</th><th>Debit</th><th>Credit</th><th>Balance</th><th>Actions</th></tr></thead>
              <tbody>
                {accounts.map((a) => (
                  <tr key={a.id}>
                    <td><strong>{a.code}</strong></td>
                    <td>{a.name}</td>
                    <td>{a.type}</td>
                    <td>{a.parentName ?? '—'}</td>
                    <td>{money(a.debitTotal)}</td>
                    <td>{money(a.creditTotal)}</td>
                    <td><strong>{money(a.balance)}</strong></td>
                    <td>
                      <div className="btn-row" style={{ gap: 6 }}>
                        <button type="button" className="btn-soft" onClick={() => void openAccountLedger(a)}>Ledger</button>
                        {!a.isSystem && a.txCount === 0 ? (
                          <button type="button" className="ghost-btn" onClick={() => void deleteAccount(a)} aria-label="Delete account"><Trash2 size={14} /></button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* C. CASH MANAGEMENT */}
      {!loading && tab === 'cash' && cashData ? (
        <>
          <div className="erp-kpi-grid">
            <div className="card"><div className="sub">Cash on Hand (1010)</div><div style={{ fontSize: 20, fontWeight: 800 }}>{money(cashData.currentBalance)}</div></div>
            <div className="card"><div className="sub">Period Inflows</div><div style={{ fontSize: 20, fontWeight: 800, color: '#0f766e' }}>{money(cashData.periodInflows)}</div></div>
            <div className="card"><div className="sub">Period Outflows</div><div style={{ fontSize: 20, fontWeight: 800, color: '#b91c1c' }}>{money(cashData.periodOutflows)}</div></div>
          </div>
          <div className="card">
            <div className="block-head">
              <h2><Banknote size={16} style={{ marginRight: 6, verticalAlign: '-2px' }} />Cash Register Transactions</h2>
              <div className="btn-row">
                <button type="button" className="btn-soft" onClick={() => go('shifts')}>POS Shifts</button>
                <button type="button" className="btn-dark" onClick={() => setCashModalOpen(true)}><Plus size={14} /> Record Cash Tx</button>
              </div>
            </div>
            {!cashData.transactions.length ? (
              <div className="empty mt">No cash ledger movements recorded yet.</div>
            ) : (
              <div className="table-wrap mt">
                <table>
                  <thead><tr><th>Entry #</th><th>Date</th><th>Reference</th><th>Description</th><th>Inflow</th><th>Outflow</th></tr></thead>
                  <tbody>
                    {cashData.transactions.map((t) => (
                      <tr key={t.id}>
                        <td><strong>{t.entryNumber}</strong></td>
                        <td>{formatWhen(t.entryDate)}</td>
                        <td>{t.reference || '—'}</td>
                        <td>{t.description}</td>
                        <td style={{ color: '#0f766e' }}>{t.inflow > 0 ? money(t.inflow) : '—'}</td>
                        <td style={{ color: '#b91c1c' }}>{t.outflow > 0 ? money(t.outflow) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {finIntel ? (
            <FinancialIntelligencePanel finIntel={finIntel} intelDays={intelDays} onDaysChange={setIntelDays} />
          ) : null}
        </>
      ) : null}

      {/* D. BANK MANAGEMENT */}
      {!loading && tab === 'bank' && bankData ? (
        <>
          <div className="card">
            <div className="block-head">
              <h2><Landmark size={16} style={{ marginRight: 6, verticalAlign: '-2px' }} />Bank Accounts</h2>
              <div className="btn-row">
                <button type="button" className="btn-soft" onClick={() => setBankTxOpen(true)} disabled={!bankData.accounts.length}>
                  <ArrowLeftRight size={14} /> Deposit / Withdraw / Transfer
                </button>
                <button type="button" className="btn-dark" onClick={() => setBankAddOpen(true)}><Plus size={14} /> Add Bank Account</button>
              </div>
            </div>
            {!bankData.accounts.length ? (
              <div className="empty mt">No bank accounts configured for this branch yet.</div>
            ) : (
              <div className="table-wrap mt">
                <table>
                  <thead><tr><th>GL Code</th><th>Bank</th><th>Title</th><th>Account #</th><th>Opening</th><th>Current Balance</th></tr></thead>
                  <tbody>
                    {bankData.accounts.map((b) => (
                      <tr key={b.id}>
                        <td><strong>{b.glCode}</strong></td>
                        <td>{b.bankName}</td>
                        <td>{b.accountTitle}</td>
                        <td>{b.accountNumber}</td>
                        <td>{money(b.openingBalance)}</td>
                        <td><strong>{money(b.currentBalance)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <h2>Bank Transactions &amp; Reconciliation</h2>
            {!bankData.transactions.length ? (
              <div className="empty mt">No bank transactions posted yet.</div>
            ) : (
              <div className="table-wrap mt">
                <table>
                  <thead><tr><th>Date</th><th>Bank</th><th>Type</th><th>Reference</th><th>Amount</th><th>Status</th><th>Reconcile</th></tr></thead>
                  <tbody>
                    {bankData.transactions.map((t) => (
                      <tr key={t.id}>
                        <td>{formatWhen(t.txDate)}</td>
                        <td>{t.bankLabel}</td>
                        <td>{t.txType.replace(/_/g, ' ')}</td>
                        <td>{t.reference || '—'}</td>
                        <td><strong>{money(t.amount)}</strong></td>
                        <td><span className={t.reconcileStatus === 'reconciled' ? 'tag on' : 'tag off'}>{t.reconcileStatus}</span></td>
                        <td>
                          <select
                            className="select"
                            value={t.reconcileStatus}
                            onChange={(e) => void setReconcile(t.id, e.target.value as 'unmatched' | 'matched' | 'reconciled')}
                            aria-label="Reconciliation status"
                          >
                            <option value="unmatched">Unmatched</option>
                            <option value="matched">Matched</option>
                            <option value="reconciled">Reconciled</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {finIntel ? (
            <FinancialIntelligencePanel finIntel={finIntel} intelDays={intelDays} onDaysChange={setIntelDays} />
          ) : null}
        </>
      ) : null}

      {/* E. RECEIVABLES */}
      {!loading && tab === 'receivables' && receivablesData ? (
        <div className="card">
          <div className="block-head">
            <div>
              <h2><BookOpen size={16} style={{ marginRight: 6, verticalAlign: '-2px' }} />Customer Receivables (Khata &amp; GL 1110)</h2>
              <p className="sub">Khata Total: <strong>{money(receivablesData.totalReceivables)}</strong> · GL Balance: <strong>{money(receivablesData.glBalance)}</strong></p>
            </div>
            <button type="button" className="btn-dark" onClick={() => go('khata')}>Open Khata Collections</button>
          </div>
          {!receivablesData.accounts.length ? (
            <div className="empty mt">No customer credit accounts in this branch.</div>
          ) : (
            <div className="table-wrap mt">
              <table>
                <thead><tr><th>Customer</th><th>Phone</th><th>Type</th><th>Limit</th><th>Outstanding</th><th>Status</th></tr></thead>
                <tbody>
                  {receivablesData.accounts.map((a) => (
                    <tr key={a.id}>
                      <td><strong>{a.customerName}</strong></td>
                      <td>{a.phone}</td>
                      <td>{a.customerType}</td>
                      <td>{money(a.creditLimit)}</td>
                      <td><strong>{money(a.currentBalance)}</strong></td>
                      <td><span className={a.status === 'active' ? 'tag on' : 'tag off'}>{a.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* F. PAYABLES */}
      {!loading && tab === 'payables' && payablesData ? (
        <div className="card">
          <div className="block-head">
            <div>
              <h2><Building2 size={16} style={{ marginRight: 6, verticalAlign: '-2px' }} />Supplier Payables (PO / GRN &amp; GL 2010)</h2>
              <p className="sub">Unpaid Received Balance: <strong>{money(payablesData.totalPayable)}</strong> · GL Balance: <strong>{money(payablesData.glBalance)}</strong></p>
            </div>
            <button type="button" className="btn-dark" onClick={() => go('purchasing', 'tab=purchases')}>Record Supplier Payment</button>
          </div>
          {!payablesData.invoices.length ? (
            <div className="empty mt">No purchase invoices recorded for this branch.</div>
          ) : (
            <div className="table-wrap mt">
              <table>
                <thead><tr><th>Invoice #</th><th>Supplier</th><th>Status</th><th>Total</th><th>Paid</th><th>Balance</th></tr></thead>
                <tbody>
                  {payablesData.invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td><strong>{inv.number}</strong></td>
                      <td>{inv.supplierName}</td>
                      <td><span className={inv.status === 'received' ? 'tag on' : 'tag off'}>{inv.status}</span></td>
                      <td>{money(inv.total)}</td>
                      <td>{money(inv.paid)}</td>
                      <td><strong>{money(inv.balance)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* G. EXPENSES */}
      {!loading && tab === 'expenses' && expenseData ? (
        <div className="card">
          <div className="block-head">
            <div>
              <h2><Receipt size={16} style={{ marginRight: 6, verticalAlign: '-2px' }} />Operating Expenses</h2>
              <p className="sub">Total Paid Expenses: <strong>{money(expenseData.totalPaid)}</strong></p>
            </div>
            <button type="button" className="btn-dark" onClick={() => setExpModalOpen(true)}><Plus size={14} /> Record Expense</button>
          </div>
          {!expenseData.items.length ? (
            <div className="empty mt">No expenses recorded yet.</div>
          ) : (
            <div className="table-wrap mt">
              <table>
                <thead><tr><th>Expense #</th><th>Date</th><th>Category</th><th>GL Account</th><th>Source</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {expenseData.items.map((ex) => (
                    <tr key={ex.id}>
                      <td><strong>{ex.expenseNumber}</strong></td>
                      <td>{formatWhen(ex.expenseDate)}</td>
                      <td>{ex.categoryName}</td>
                      <td>{ex.accountLabel}</td>
                      <td>{ex.paymentSource}</td>
                      <td><strong>{money(ex.amount)}</strong></td>
                      <td><span className={ex.status === 'paid' ? 'tag on' : 'tag off'}>{ex.status}</span></td>
                      <td>
                        {ex.status !== 'paid' && ex.status !== 'rejected' ? (
                          <button type="button" className="btn-soft" onClick={() => void updateExpenseStatus(ex.id, 'paid')}>Mark Paid</button>
                        ) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* H. JOURNAL & VOUCHERS */}
      {!loading && tab === 'journals' && journalsData ? (
        <div className="card">
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: 8 }}>
            <input value={jQuery} onChange={(e) => { setJQuery(e.target.value); setJPage(1) }} placeholder="Search entry #, reference, or description..." />
            <select className="select" value={jVoucherFilter} onChange={(e) => { setJVoucherFilter(e.target.value); setJPage(1) }}>
              <option value="all">All voucher types</option>
              <option value="journal">Journal Voucher</option>
              <option value="payment">Payment Voucher</option>
              <option value="receipt">Receipt Voucher</option>
              <option value="contra">Contra Voucher</option>
              <option value="auto_pos">Auto POS</option>
              <option value="auto_return">Auto Return</option>
              <option value="auto_purchase">Auto GRN</option>
              <option value="auto_supplier_payment">Auto Supplier Payment</option>
              <option value="auto_khata_payment">Auto Khata Recovery</option>
              <option value="auto_expense">Auto Expense</option>
              <option value="auto_cod">Auto COD</option>
            </select>
            <button type="button" className="btn-dark" onClick={() => setJModalOpen(true)}><Plus size={14} /> New Voucher</button>
          </div>
          {!journalsData.items.length ? (
            <div className="empty mt">No vouchers found.</div>
          ) : (
            <>
              <div className="table-wrap mt">
                <table>
                  <thead><tr><th>Entry #</th><th>Date</th><th>Voucher</th><th>Description</th><th>Debit</th><th>Credit</th><th>Status</th><th>Action</th></tr></thead>
                  <tbody>
                    {journalsData.items.map((j) => (
                      <tr key={j.id}>
                        <td><strong>{j.entryNumber}</strong></td>
                        <td>{formatWhen(j.entryDate)}</td>
                        <td>{j.voucherType.replace(/_/g, ' ')}</td>
                        <td>{j.description}</td>
                        <td>{money(j.totalDebit)}</td>
                        <td>{money(j.totalCredit)}</td>
                        <td><span className={j.status === 'posted' ? 'tag on' : 'tag off'}>{j.status}</span></td>
                        <td>
                          {j.status === 'posted' && !j.reversedEntryId ? (
                            <button type="button" className="btn-soft" onClick={() => { setReverseTarget(j); setReverseReason('') }}>
                              <RotateCcw size={13} /> Reverse
                            </button>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="block-head mt">
                <span className="sub">Page {journalsData.pagination.page} of {journalsData.pagination.totalPages} ({journalsData.pagination.total} entries)</span>
                <div className="btn-row">
                  <button type="button" className="btn-soft" disabled={jPage <= 1} onClick={() => setJPage((p) => p - 1)}>Prev</button>
                  <button type="button" className="btn-soft" disabled={jPage >= journalsData.pagination.totalPages} onClick={() => setJPage((p) => p + 1)}>Next</button>
                </div>
              </div>
            </>
          )}
        </div>
      ) : null}

      {/* I. FINANCIAL STATEMENTS */}
      {!loading && tab === 'statements' && stmtData ? (
        <div className="card">
          <div className="block-head" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div className="btn-row">
              <button type="button" className={stmtTab === 'trial_balance' ? 'chip on' : 'chip'} onClick={() => setStmtTab('trial_balance')}>Trial Balance</button>
              <button type="button" className={stmtTab === 'profit_loss' ? 'chip on' : 'chip'} onClick={() => setStmtTab('profit_loss')}>Profit &amp; Loss</button>
              <button type="button" className={stmtTab === 'balance_sheet' ? 'chip on' : 'chip'} onClick={() => setStmtTab('balance_sheet')}>Balance Sheet</button>
            </div>
            <button type="button" className="btn-dark" onClick={exportStatementCsv}><Download size={14} /> Export CSV</button>
          </div>

          {stmtTab === 'trial_balance' ? (
            <div className="table-wrap mt">
              <table>
                <thead><tr><th>Code</th><th>Account</th><th>Type</th><th>Debit Balance</th><th>Credit Balance</th></tr></thead>
                <tbody>
                  {stmtData.trialBalance.rows.map((r) => (
                    <tr key={r.id}>
                      <td><strong>{r.code}</strong></td><td>{r.name}</td><td>{r.type}</td>
                      <td>{r.debitBalance > 0 ? money(r.debitBalance) : '—'}</td>
                      <td>{r.creditBalance > 0 ? money(r.creditBalance) : '—'}</td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={3}><strong>Totals ({stmtData.trialBalance.balanced ? 'Balanced' : 'Out of Balance'})</strong></td>
                    <td><strong>{money(stmtData.trialBalance.totalDebitBalance)}</strong></td>
                    <td><strong>{money(stmtData.trialBalance.totalCreditBalance)}</strong></td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : stmtTab === 'profit_loss' ? (
            <div className="erp-stack mt">
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Income &amp; Expense</th><th>Code</th><th>Amount</th></tr></thead>
                  <tbody>
                    {stmtData.profitLoss.revenues.map((r) => (
                      <tr key={r.id}><td>{r.name}</td><td>{r.code}</td><td style={{ color: '#0f766e' }}>{money(r.netBalance)}</td></tr>
                    ))}
                    <tr>
                      <td><strong>Net Sales Revenue</strong></td><td>—</td><td><strong>{money(stmtData.profitLoss.totalRevenue)}</strong></td>
                    </tr>
                    <tr>
                      <td>Cost of Goods Sold (COGS)</td><td>5010</td><td style={{ color: '#b91c1c' }}>({money(stmtData.profitLoss.cogs ?? 0)})</td>
                    </tr>
                    <tr>
                      <td><strong>Gross Profit ({stmtData.profitLoss.grossMarginPct ?? 0}% margin)</strong></td><td>—</td>
                      <td><strong style={{ color: '#0f766e' }}>{money(stmtData.profitLoss.grossProfit ?? stmtData.profitLoss.totalRevenue)}</strong></td>
                    </tr>
                    {(stmtData.profitLoss.operatingExpenses ?? stmtData.profitLoss.expenses).map((r) => (
                      <tr key={r.id}><td>{r.name}</td><td>{r.code}</td><td style={{ color: '#b91c1c' }}>({money(r.netBalance)})</td></tr>
                    ))}
                    <tr>
                      <td colSpan={2}><strong>Net Profit / (Loss)</strong></td>
                      <td><strong>{money(stmtData.profitLoss.netProfit)}</strong></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="table-wrap mt">
              <table>
                <thead><tr><th>Classification</th><th>Code</th><th>Account</th><th>Balance</th></tr></thead>
                <tbody>
                  {stmtData.balanceSheet.assets.map((r) => (
                    <tr key={r.id}><td>Asset</td><td>{r.code}</td><td>{r.name}</td><td>{money(r.netBalance)}</td></tr>
                  ))}
                  <tr><td colSpan={3}><strong>Total Assets</strong></td><td><strong>{money(stmtData.balanceSheet.totalAssets)}</strong></td></tr>
                  {stmtData.balanceSheet.liabilities.map((r) => (
                    <tr key={r.id}><td>Liability</td><td>{r.code}</td><td>{r.name}</td><td>{money(r.netBalance)}</td></tr>
                  ))}
                  {stmtData.balanceSheet.equity.map((r) => (
                    <tr key={r.id}><td>Equity</td><td>{r.code}</td><td>{r.name}</td><td>{money(r.netBalance)}</td></tr>
                  ))}
                  <tr><td>Equity</td><td>—</td><td>Current Period Net Profit</td><td>{money(stmtData.balanceSheet.retainedEarnings)}</td></tr>
                  <tr>
                    <td colSpan={3}><strong>Total Liabilities &amp; Equity ({stmtData.balanceSheet.balanced ? 'Balanced' : 'Check'})</strong></td>
                    <td><strong>{money(stmtData.balanceSheet.totalLiabilitiesAndEquity)}</strong></td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* J. INVENTORY VALUATION & BATCH COSTING */}
      {!loading && tab === 'valuation' && valData ? (
        <>
          <div className="erp-kpi-grid">
            <div className="card"><div className="sub">GL Inventory (1210)</div><div style={{ fontSize: 20, fontWeight: 800 }}>{money(valData.glInventoryBalance)}</div></div>
            <div className="card"><div className="sub">Batch Cost Valuation</div><div style={{ fontSize: 20, fontWeight: 800 }}>{money(valData.totalBatchCostValue)}</div></div>
            <div className="card"><div className="sub">Total Retail Value</div><div style={{ fontSize: 20, fontWeight: 800 }}>{money(valData.totalRetailValue)}</div></div>
            <div className="card"><div className="sub">Potential Gross Margin</div><div style={{ fontSize: 20, fontWeight: 800, color: '#0f766e' }}>{money(valData.potentialGrossMargin)}</div></div>
          </div>

          <div className="card">
            <h2>Stock Valuation by Batch (FEFO Cost Basis)</h2>
            {!valData.batches.length ? (
              <div className="empty mt">No active batches with stock in this branch.</div>
            ) : (
              <div className="table-wrap mt">
                <table>
                  <thead><tr><th>Product</th><th>SKU</th><th>Batch</th><th>Expiry</th><th>Qty</th><th>Unit Cost</th><th>Cost Value</th><th>Retail Value</th></tr></thead>
                  <tbody>
                    {valData.batches.map((b) => (
                      <tr key={b.id}>
                        <td><strong>{b.productName}</strong></td><td>{b.sku}</td><td>{b.batchNumber}</td><td>{b.expiry}</td>
                        <td>{b.quantity}</td><td>{money(b.unitCost)}</td>
                        <td><strong>{money(b.totalCost)}</strong></td><td>{money(b.retailValue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <h2>Product Cost &amp; Margin Summary</h2>
            <div className="table-wrap mt">
              <table>
                <thead><tr><th>Product</th><th>SKU</th><th>Stock</th><th>Avg Cost</th><th>Retail Price</th><th>Cost Value</th><th>Margin %</th></tr></thead>
                <tbody>
                  {valData.products.map((p) => (
                    <tr key={p.id}>
                      <td><strong>{p.name}</strong></td><td>{p.sku}</td><td>{p.stock}</td>
                      <td>{money(p.costPrice)}</td><td>{money(p.price)}</td>
                      <td><strong>{money(p.totalCostValue)}</strong></td><td>{p.marginPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}

      {/* MODALS */}
      <Modal open={accModalOpen} title="Create GL Account" onClose={() => setAccModalOpen(false)}>
        <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={(e) => void createAccount(e)}>
          <div className="form-grid">
            <label className="field">Code<input value={newAccCode} onChange={(e) => setNewAccCode(e.target.value)} placeholder="e.g. 5140" required /></label>
            <label className="field">Type
              <select value={newAccType} onChange={(e) => setNewAccType(e.target.value as AccountType)}>
                <option value="asset">Asset</option><option value="liability">Liability</option><option value="equity">Equity</option><option value="revenue">Revenue</option><option value="expense">Expense</option>
              </select>
            </label>
          </div>
          <label className="field">Account Name<input value={newAccName} onChange={(e) => setNewAccName(e.target.value)} required /></label>
          <label className="field">Parent Account (optional)
            <select value={newAccParent} onChange={(e) => setNewAccParent(e.target.value)}>
              <option value="">None</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
            </select>
          </label>
          <label className="field">Description<input value={newAccDesc} onChange={(e) => setNewAccDesc(e.target.value)} /></label>
          <div className="modal-actions">
            <button type="button" className="btn-soft" onClick={() => setAccModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn-dark" disabled={busy}>{busy ? 'Saving…' : 'Create Account'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(ledgerModalAcc)} title={ledgerModalAcc ? `Ledger · ${ledgerModalAcc.code} ${ledgerModalAcc.name}` : 'Ledger'} onClose={() => setLedgerModalAcc(null)}>
        {ledgerModalAcc ? (
          <div className="erp-stack" style={{ gap: 10 }}>
            <div className="sub">Opening: <strong>{money(ledgerBalances.openingBalance)}</strong> · Closing: <strong>{money(ledgerBalances.closingBalance)}</strong></div>
            {!ledgerRows.length ? <div className="empty">No entries for this account.</div> : (
              <div className="table-wrap" style={{ maxHeight: 300, overflowY: 'auto' }}>
                <table>
                  <thead><tr><th>Entry #</th><th>Date</th><th>Description</th><th>Debit</th><th>Credit</th><th>Balance</th></tr></thead>
                  <tbody>
                    {ledgerRows.map((r) => (
                      <tr key={r.id}>
                        <td>{r.entryNumber}</td><td>{formatWhen(r.entryDate)}</td><td>{r.description}</td>
                        <td>{r.debit > 0 ? money(r.debit) : '—'}</td><td>{r.credit > 0 ? money(r.credit) : '—'}</td>
                        <td><strong>{money(r.balanceAfter)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      <Modal open={cashModalOpen} title="Record Cash Transaction" onClose={() => setCashModalOpen(false)}>
        <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={(e) => void submitCashTx(e)}>
          <label className="field">Transaction Type
            <select value={cashKind} onChange={(e) => setCashKind(e.target.value as typeof cashKind)}>
              <option value="receipt">Cash Receipt (Inflow)</option>
              <option value="payment">Cash Payment (Outflow)</option>
              <option value="adjustment_in">Cash Adjustment (+)</option>
              <option value="adjustment_out">Cash Adjustment (-)</option>
            </select>
          </label>
          <label className="field">Counter Account
            <select value={cashCounterId} onChange={(e) => setCashCounterId(e.target.value)} required>
              {(cashData?.counterAccounts ?? []).map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
            </select>
          </label>
          <div className="form-grid">
            <label className="field">Amount<input type="number" step="0.01" min="0.01" value={cashAmount} onChange={(e) => setCashAmount(e.target.value)} required /></label>
            <label className="field">Reference<input value={cashRef} onChange={(e) => setCashRef(e.target.value)} /></label>
          </div>
          <label className="field">Description / Reason<input value={cashDesc} onChange={(e) => setCashDesc(e.target.value)} required /></label>
          <div className="modal-actions">
            <button type="button" className="btn-soft" onClick={() => setCashModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn-dark" disabled={busy}>{busy ? 'Posting…' : 'Post Cash Entry'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={bankAddOpen} title="Add Bank Account" onClose={() => setBankAddOpen(false)}>
        <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={(e) => void submitBankCreate(e)}>
          <label className="field">Bank Name<input value={bName} onChange={(e) => setBName(e.target.value)} required /></label>
          <label className="field">Account Title<input value={bTitle} onChange={(e) => setBTitle(e.target.value)} required /></label>
          <div className="form-grid">
            <label className="field">Account Number<input value={bNumber} onChange={(e) => setBNumber(e.target.value)} required /></label>
            <label className="field">Opening Balance<input type="number" step="0.01" min="0" value={bOpening} onChange={(e) => setBOpening(e.target.value)} /></label>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-soft" onClick={() => setBankAddOpen(false)}>Cancel</button>
            <button type="submit" className="btn-dark" disabled={busy}>Save Bank</button>
          </div>
        </form>
      </Modal>

      <Modal open={bankTxOpen} title="Bank Deposit / Withdrawal / Transfer" onClose={() => setBankTxOpen(false)}>
        <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={(e) => void submitBankTx(e)}>
          <label className="field">Transaction Type
            <select value={bTxType} onChange={(e) => setBTxType(e.target.value as typeof bTxType)}>
              <option value="deposit">Deposit (Cash → Bank)</option>
              <option value="withdrawal">Withdrawal (Bank → Cash)</option>
              <option value="transfer">Bank-to-Bank Transfer</option>
            </select>
          </label>
          <label className="field">Source Bank
            <select value={bTxSrc} onChange={(e) => setBTxSrc(e.target.value)} required>
              {(bankData?.accounts ?? []).map((b) => <option key={b.id} value={b.id}>{b.bankName} ({b.accountNumber})</option>)}
            </select>
          </label>
          {bTxType === 'transfer' ? (
            <label className="field">Destination Bank
              <select value={bTxDest} onChange={(e) => setBTxDest(e.target.value)} required>
                <option value="">Choose destination…</option>
                {(bankData?.accounts ?? []).filter((b) => b.id !== bTxSrc).map((b) => <option key={b.id} value={b.id}>{b.bankName} ({b.accountNumber})</option>)}
              </select>
            </label>
          ) : null}
          <div className="form-grid">
            <label className="field">Amount<input type="number" step="0.01" min="0.01" value={bTxAmt} onChange={(e) => setBTxAmt(e.target.value)} required /></label>
            <label className="field">Reference<input value={bTxRef} onChange={(e) => setBTxRef(e.target.value)} /></label>
          </div>
          <label className="field">Description<input value={bTxDesc} onChange={(e) => setBTxDesc(e.target.value)} required /></label>
          <div className="modal-actions">
            <button type="button" className="btn-soft" onClick={() => setBankTxOpen(false)}>Cancel</button>
            <button type="submit" className="btn-dark" disabled={busy}>Post Bank Tx</button>
          </div>
        </form>
      </Modal>

      <Modal open={expModalOpen} title="Record Expense" onClose={() => setExpModalOpen(false)}>
        <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={(e) => void submitExpense(e)}>
          <div className="form-grid">
            <label className="field">Category
              <select value={expCatId} onChange={(e) => setExpCatId(e.target.value)} required>
                {(expenseData?.categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="field">GL Expense Account
              <select value={expAccId} onChange={(e) => setExpAccId(e.target.value)} required>
                {(expenseData?.expenseAccounts ?? []).map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
              </select>
            </label>
          </div>
          <div className="form-grid">
            <label className="field">Payment Source
              <select value={expSource} onChange={(e) => setExpSource(e.target.value as 'Cash' | 'Bank')}>
                <option value="Cash">Cash</option><option value="Bank">Bank</option>
              </select>
            </label>
            {expSource === 'Bank' ? (
              <label className="field">Bank Account
                <select value={expBankId} onChange={(e) => setExpBankId(e.target.value)}>
                  <option value="">Default Bank (1020)</option>
                  {(expenseData?.banks ?? []).map((b) => <option key={b.id} value={b.id}>{b.bankName}</option>)}
                </select>
              </label>
            ) : (
              <label className="field">Date<input type="date" value={expDate} onChange={(e) => setExpDate(e.target.value)} required /></label>
            )}
          </div>
          <div className="form-grid">
            <label className="field">Amount<input type="number" step="0.01" min="0.01" value={expAmt} onChange={(e) => setExpAmt(e.target.value)} required /></label>
            <label className="field">Reference<input value={expRef} onChange={(e) => setExpRef(e.target.value)} /></label>
          </div>
          <label className="field">Description<input value={expDesc} onChange={(e) => setExpDesc(e.target.value)} required /></label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={expPayNow} onChange={(e) => setExpPayNow(e.target.checked)} style={{ width: 'auto' }} />
            <span>Mark Paid immediately &amp; post to General Ledger</span>
          </label>
          <div className="modal-actions">
            <button type="button" className="btn-soft" onClick={() => setExpModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn-dark" disabled={busy}>Save Expense</button>
          </div>
        </form>
      </Modal>

      <Modal open={jModalOpen} title="Post Journal / Voucher" onClose={() => setJModalOpen(false)}>
        <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={(e) => void submitJournal(e)}>
          <div className="form-grid">
            <label className="field">Voucher Type
              <select value={jType} onChange={(e) => setJType(e.target.value as typeof jType)}>
                <option value="journal">Journal Voucher</option>
                <option value="payment">Payment Voucher</option>
                <option value="receipt">Receipt Voucher</option>
                <option value="contra">Contra Voucher</option>
              </select>
            </label>
            <label className="field">Entry Date<input type="date" value={jDate} onChange={(e) => setJDate(e.target.value)} required /></label>
          </div>
          <div className="form-grid">
            <label className="field">Reference<input value={jRef} onChange={(e) => setJRef(e.target.value)} /></label>
            <label className="field">Description<input value={jDesc} onChange={(e) => setJDesc(e.target.value)} required /></label>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Account</th><th>Debit</th><th>Credit</th><th /></tr></thead>
              <tbody>
                {jLines.map((line, idx) => (
                  <tr key={idx}>
                    <td>
                      <select value={line.accountId} onChange={(e) => setJLines((prev) => prev.map((r, i) => (i === idx ? { ...r, accountId: e.target.value } : r)))} required>
                        <option value="">Choose account…</option>
                        {accounts.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
                      </select>
                    </td>
                    <td><input type="number" step="0.01" min="0" value={line.debit} onChange={(e) => setJLines((prev) => prev.map((r, i) => (i === idx ? { ...r, debit: e.target.value, credit: e.target.value ? '' : r.credit } : r)))} style={{ width: 90 }} /></td>
                    <td><input type="number" step="0.01" min="0" value={line.credit} onChange={(e) => setJLines((prev) => prev.map((r, i) => (i === idx ? { ...r, credit: e.target.value, debit: e.target.value ? '' : r.debit } : r)))} style={{ width: 90 }} /></td>
                    <td>{jLines.length > 2 ? <button type="button" className="ghost-btn" onClick={() => setJLines((prev) => prev.filter((_, i) => i !== idx))}>×</button> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="block-head">
            <button type="button" className="btn-soft" onClick={() => setJLines((prev) => [...prev, { accountId: '', debit: '', credit: '', memo: '' }])}>+ Add Line</button>
            <span className="sub" style={{ color: jBalanced ? '#0f766e' : '#b91c1c' }}>
              Debit: {money(jDebitSum)} · Credit: {money(jCreditSum)} {jBalanced ? '(Balanced)' : '(Unbalanced)'}
            </span>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-soft" onClick={() => setJModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn-dark" disabled={busy || !jBalanced}>Post Voucher</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(reverseTarget)} title={reverseTarget ? `Reverse ${reverseTarget.entryNumber}` : 'Reverse Entry'} subtitle="Creates an immutable contra journal entry; original entry is preserved." onClose={() => setReverseTarget(null)}>
        <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={(e) => void confirmReverse(e)}>
          <label className="field">Reversal Reason<input value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} placeholder="e.g. Posted to wrong expense account" required /></label>
          <div className="modal-actions">
            <button type="button" className="btn-soft" onClick={() => setReverseTarget(null)}>Cancel</button>
            <button type="submit" className="btn-dark" disabled={busy}>Confirm Reversal</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export function AccountingHubPage() { return <FinanceWorkspace defaultTab="hub" /> }
export function ChartOfAccountsPage() { return <FinanceWorkspace defaultTab="accounts" /> }
export function CashManagementPage() { return <FinanceWorkspace defaultTab="cash" /> }
export function BankManagementPage() { return <FinanceWorkspace defaultTab="bank" /> }
export function ReceivablesPage() { return <FinanceWorkspace defaultTab="receivables" /> }
export function PayablesPage() { return <FinanceWorkspace defaultTab="payables" /> }
export function ExpensesPage() { return <FinanceWorkspace defaultTab="expenses" /> }
export function JournalsPage() { return <FinanceWorkspace defaultTab="journals" /> }
export function FinancialStatementsPage() { return <FinanceWorkspace defaultTab="statements" /> }
