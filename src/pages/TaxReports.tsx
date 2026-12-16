import { useCallback, useEffect, useState } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import { formatWhen, money } from '../lib/format'
import { apiFetch } from '../services/http'

interface TaxSummary {
  grossSales: number
  outputTax: number
  returnsTotal: number
  returnsTaxCredit: number
  netOutputTax: number
  purchasesTotal: number
  inputTaxCredit: number
  netTaxPayable: number
  orderCount: number
  returnCount: number
  purchaseCount: number
  recordedTaxCount?: number
  estimatedTaxCount?: number
}

interface GlReconciliation {
  glOutputTaxLiability: number
  glInputTaxCredit: number
  glTaxAdjustments: number
  glNetTaxPayable: number
}

interface TaxRow {
  id: string
  reference: string
  party: string
  channel?: string
  date: string
  grossAmount: number
  taxableAmount: number
  taxAmount: number
  taxSource?: 'recorded' | 'estimated'
}

export function TaxReportsPage() {
  const { snapshot, activeStoreId, notify } = useDashboard()
  const stores = snapshot?.pharmacies ?? []
  const [storeId, setStoreId] = useState(activeStoreId || stores[0]?.id || '')
  const effectiveStoreId = activeStoreId || storeId || stores[0]?.id || ''

  const [gstRate, setGstRate] = useState('18')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<{
    gstRate: number
    summary: TaxSummary
    glReconciliation?: GlReconciliation
    salesRows: TaxRow[]
    purchaseRows: TaxRow[]
  } | null>(null)

  const load = useCallback(async () => {
    if (!effectiveStoreId) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const p = new URLSearchParams({ storeId: effectiveStoreId, gstRate })
      if (from) p.set('from', from)
      if (to) p.set('to', to)
      const res = (await apiFetch(`/admin/erp/tax-reports?${p.toString()}`)) as typeof data
      setData(res)
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Failed to load tax report')
    } finally {
      setLoading(false)
    }
  }, [effectiveStoreId, gstRate, from, to, notify])

  useEffect(() => {
    void load()
  }, [load])

  const exportCsv = () => {
    if (!data) return
    const header = ['Type', 'Reference', 'Party', 'Date', 'Gross Amount', 'Taxable Value', `Tax (${data.gstRate}%)`]
    const rows = [
      ...data.salesRows.map((r) => ['Sale', r.reference, r.party, r.date, r.grossAmount, r.taxableAmount, r.taxAmount]),
      ...data.purchaseRows.map((r) => ['Purchase', r.reference, r.party, r.date, r.grossAmount, r.taxableAmount, r.taxAmount]),
    ]
    const csv = [header, ...rows]
      .map((line) => line.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `hera-tax-report-${effectiveStoreId}-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="erp-stack">
      <div className="erp-page-head">
        <div>
          <h1 className="erp-h1">Tax &amp; GST Reports</h1>
          <p className="erp-sub">Output tax on retail/online sales, return tax credits, and input tax credits on received purchases.</p>
        </div>
        <div className="erp-topbar-right">
          {!activeStoreId ? (
            <select className="select" value={effectiveStoreId} onChange={(e) => setStoreId(e.target.value)} aria-label="Branch">
              {stores.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          ) : null}
          <select className="select" value={gstRate} onChange={(e) => setGstRate(e.target.value)} aria-label="GST Rate">
            <option value="0">0% (Exempt)</option>
            <option value="5">5% GST</option>
            <option value="12">12% GST</option>
            <option value="17">17% GST</option>
            <option value="18">18% GST</option>
          </select>
          <input type="date" className="select" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <input type="date" className="select" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          <button type="button" className="btn-soft" onClick={() => void load()}>
            <RefreshCw size={13} /> Refresh
          </button>
          <button type="button" className="btn-dark" disabled={!data} onClick={exportCsv}>
            <Download size={13} /> Export CSV
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="card"><div className="empty">Calculating tax summary…</div></div>
      ) : data ? (
        <>
          <div className="erp-kpi-grid">
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Gross Sales ({data.summary.orderCount})</span>
              <div className="erp-kpi-val">{money(data.summary.grossSales)}</div>
              <span className="erp-kpi-hint">Output Tax: {money(data.summary.outputTax)}</span>
            </div>
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Return Credits ({data.summary.returnCount})</span>
              <div className="erp-kpi-val">{money(data.summary.returnsTaxCredit)}</div>
              <span className="erp-kpi-hint">Returns: {money(data.summary.returnsTotal)}</span>
            </div>
            <div className="erp-kpi-card">
              <span className="erp-kpi-label">Input Tax ({data.summary.purchaseCount})</span>
              <div className="erp-kpi-val">{money(data.summary.inputTaxCredit)}</div>
              <span className="erp-kpi-hint">Purchases: {money(data.summary.purchasesTotal)}</span>
            </div>
            <div className="erp-kpi-card highlight">
              <span className="erp-kpi-label">Net Tax Payable (Tx)</span>
              <div className="erp-kpi-val">{money(data.summary.netTaxPayable)}</div>
              <span className="erp-kpi-hint">
                Recorded: {data.summary.recordedTaxCount ?? 0} · Estimated: {data.summary.estimatedTaxCount ?? 0}
              </span>
            </div>
          </div>

          {data.glReconciliation ? (
            <section className="card">
              <div className="card-head">
                <h3>General Ledger Tax Reconciliation</h3>
                <span className="sub">Live balances from posted journals (Accounts 2110, 1230, 5150)</span>
              </div>
              <div className="erp-kpi-grid">
                <div className="erp-kpi-card">
                  <span className="erp-kpi-label">Output Tax Liability (2110)</span>
                  <div className="erp-kpi-val">{money(data.glReconciliation.glOutputTaxLiability)}</div>
                </div>
                <div className="erp-kpi-card">
                  <span className="erp-kpi-label">Input Tax Credit (1230)</span>
                  <div className="erp-kpi-val">{money(data.glReconciliation.glInputTaxCredit)}</div>
                </div>
                <div className="erp-kpi-card">
                  <span className="erp-kpi-label">Tax Adjustments (5150)</span>
                  <div className="erp-kpi-val">{money(data.glReconciliation.glTaxAdjustments)}</div>
                </div>
                <div className="erp-kpi-card highlight">
                  <span className="erp-kpi-label">GL Net Tax Payable</span>
                  <div className="erp-kpi-val">{money(data.glReconciliation.glNetTaxPayable)}</div>
                </div>
              </div>
            </section>
          ) : null}

          <section className="card table-wrap">
            <div className="card-head">
              <h3>Sales Output Tax Breakdown ({data.salesRows.length})</h3>
            </div>
            {data.salesRows.length === 0 ? (
              <div className="empty">No non-cancelled orders in this period.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>ORDER #</th>
                    <th>CHANNEL</th>
                    <th>CUSTOMER</th>
                    <th>DATE</th>
                    <th>GROSS</th>
                    <th>TAXABLE</th>
                    <th>OUTPUT TAX ({data.gstRate}%)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.salesRows.slice(0, 50).map((r) => (
                    <tr key={r.id}>
                      <td><strong>{r.reference}</strong></td>
                      <td>{r.channel || 'Online'}</td>
                      <td>{r.party}</td>
                      <td>{formatWhen(r.date)}</td>
                      <td>{money(r.grossAmount)}</td>
                      <td>{money(r.taxableAmount)}</td>
                      <td><strong>{money(r.taxAmount)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="card table-wrap">
            <div className="card-head">
              <h3>Purchase Input Tax Breakdown ({data.purchaseRows.length})</h3>
            </div>
            {data.purchaseRows.length === 0 ? (
              <div className="empty">No received purchase invoices in this period.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>INVOICE #</th>
                    <th>SUPPLIER</th>
                    <th>RECEIVED DATE</th>
                    <th>GROSS</th>
                    <th>TAXABLE</th>
                    <th>INPUT TAX ({data.gstRate}%)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.purchaseRows.slice(0, 50).map((r) => (
                    <tr key={r.id}>
                      <td><strong>{r.reference}</strong></td>
                      <td>{r.party}</td>
                      <td>{formatWhen(r.date)}</td>
                      <td>{money(r.grossAmount)}</td>
                      <td>{money(r.taxableAmount)}</td>
                      <td><strong>{money(r.taxAmount)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      ) : null}
    </div>
  )
}
