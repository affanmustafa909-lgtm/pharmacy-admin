import { useEffect, useState } from 'react'
import { Modal } from '../components/Modal'
import { Toggle } from '../components/Toggle'
import { useDashboard } from '../context/DashboardContext'
import { apiFetch } from '../services/http'

type TabId = 'vouchers' | 'points' | 'rules'

interface Voucher {
  id: string
  code: string
  label: string
  kind: 'PERCENT' | 'FIXED'
  value: number
  minOrder: number
  maxDiscount: number | null
  usageLimit: number | null
  perCustomerLimit: number
  startsAt: string | null
  expiresAt: string | null
  active: boolean
  usedCount: number
  state: 'live' | 'inactive' | 'expired' | 'used_up'
}

interface Redemption {
  id: string
  code: string
  customerName: string
  orderNumber: string
  amount: number
  createdAt: string
}

interface LedgerRow {
  id: string
  customerName: string
  points: number
  reason: string
  orderNumber: string
  createdAt: string
}

interface ReferralRow {
  id: string
  referrerName: string
  refereeName: string
  rewarded: boolean
  createdAt: string
}

interface Config {
  loyaltyEnabled: boolean
  pointsPerCurrency: number
  pointValue: number
  referrerRewardPoints: number
  refereeRewardPoints: number
  bfpEnabled: boolean
}

interface Overview {
  config: Config
  vouchers: Voucher[]
  redemptions: Redemption[]
  ledger: LedgerRow[]
  referrals: ReferralRow[]
}

const TABS: { id: TabId; label: string }[] = [
  { id: 'vouchers', label: 'Vouchers' },
  { id: 'points', label: 'Points & referrals' },
  { id: 'rules', label: 'Rules' },
]

const emptyVoucher = {
  code: '',
  label: '',
  kind: 'PERCENT' as 'PERCENT' | 'FIXED',
  value: '10',
  minOrder: '0',
  maxDiscount: '',
  usageLimit: '',
  perCustomerLimit: '1',
  startsAt: '',
  expiresAt: '',
}

function errText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

function dateText(value?: string | null) {
  return value ? new Date(value).toLocaleDateString() : '—'
}

/** Converts a datetime-local value to an ISO string, or null when empty or invalid. */
function toIso(value: string) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function discountText(voucher: Voucher) {
  return voucher.kind === 'PERCENT' ? `${voucher.value}%` : `$${voucher.value.toFixed(2)}`
}

export function LoyaltyPage() {
  const { notify } = useDashboard()
  const [tab, setTab] = useState<TabId>('vouchers')
  const [data, setData] = useState<Overview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Voucher modal
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(emptyVoucher)
  const [saving, setSaving] = useState(false)

  // Points adjustment
  const [adjust, setAdjust] = useState({ email: '', points: '', reason: '' })
  const [adjusting, setAdjusting] = useState(false)

  // Rules
  const [rules, setRules] = useState<Config | null>(null)
  const [savingRules, setSavingRules] = useState(false)

  async function load() {
    setLoading(true)
    setError('')
    try {
      const payload = (await apiFetch('/admin/loyalty/overview')) as Overview
      setData(payload)
      setRules(payload.config)
    } catch (err) {
      setError(errText(err, 'Could not load promotions'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  function openNew() {
    setForm(emptyVoucher)
    setOpen(true)
  }

  async function saveVoucher() {
    const value = Number(form.value)
    if (form.code.trim().length < 3) return notify('Voucher code needs at least 3 characters')
    if (!Number.isFinite(value) || value <= 0) return notify('Enter a discount value greater than 0')
    if (form.kind === 'PERCENT' && value > 100) return notify('A percentage cannot be more than 100')
    const startsAt = toIso(form.startsAt)
    const expiresAt = toIso(form.expiresAt)
    if (startsAt && expiresAt && expiresAt <= startsAt) return notify('Expiry must be after the start date')

    setSaving(true)
    try {
      await apiFetch('/admin/loyalty/vouchers', {
        method: 'POST',
        body: JSON.stringify({
          code: form.code.trim(),
          label: form.label.trim(),
          kind: form.kind,
          value,
          minOrder: Number(form.minOrder) || 0,
          maxDiscount: form.maxDiscount ? Number(form.maxDiscount) : null,
          usageLimit: form.usageLimit ? Number(form.usageLimit) : null,
          perCustomerLimit: Math.max(1, Math.floor(Number(form.perCustomerLimit) || 1)),
          startsAt,
          expiresAt,
          active: true,
        }),
      })
      notify('Voucher created')
      setOpen(false)
      await load()
    } catch (err) {
      notify(errText(err, 'Could not create the voucher'))
    } finally {
      setSaving(false)
    }
  }

  async function setVoucherActive(voucher: Voucher, active: boolean) {
    try {
      await apiFetch(`/admin/loyalty/vouchers/${voucher.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active }),
      })
      notify(active ? `${voucher.code} activated` : `${voucher.code} deactivated`)
      await load()
    } catch (err) {
      notify(errText(err, 'Could not update the voucher'))
    }
  }

  async function submitAdjust() {
    const points = Math.trunc(Number(adjust.points))
    if (!adjust.email.trim()) return notify('Enter the customer email')
    if (!Number.isFinite(points) || points === 0) return notify('Enter points other than 0')
    if (adjust.reason.trim().length < 3) return notify('Add a short reason')

    setAdjusting(true)
    try {
      const result = (await apiFetch('/admin/loyalty/adjust', {
        method: 'POST',
        body: JSON.stringify({ email: adjust.email.trim(), points, reason: adjust.reason.trim() }),
      })) as { balance: number }
      notify(`Points updated. New balance: ${result.balance}`)
      setAdjust({ email: '', points: '', reason: '' })
      await load()
    } catch (err) {
      notify(errText(err, 'Could not adjust points'))
    } finally {
      setAdjusting(false)
    }
  }

  async function saveRules() {
    if (!rules) return
    const numbers = [rules.pointsPerCurrency, rules.pointValue, rules.referrerRewardPoints, rules.refereeRewardPoints]
    if (numbers.some((value) => !Number.isFinite(value) || value < 0)) return notify('Enter valid numbers (0 or more)')

    setSavingRules(true)
    try {
      await apiFetch('/admin/operations/config', {
        method: 'PUT',
        body: JSON.stringify({
          loyaltyEnabled: rules.loyaltyEnabled,
          pointsPerCurrency: rules.pointsPerCurrency,
          pointValue: rules.pointValue,
          referrerRewardPoints: Math.trunc(rules.referrerRewardPoints),
          refereeRewardPoints: Math.trunc(rules.refereeRewardPoints),
          bfpEnabled: rules.bfpEnabled,
        }),
      })
      notify('Rules saved')
      await load()
    } catch (err) {
      notify(errText(err, 'Could not save the rules'))
    } finally {
      setSavingRules(false)
    }
  }

  function setRuleNumber(key: keyof Config, raw: string) {
    setRules((current) => (current ? { ...current, [key]: raw === '' ? 0 : Number(raw) } : current))
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Promotions &amp; Loyalty</h1>
          <p className="sub">Vouchers, points, referral rewards and the rules behind them.</p>
        </div>
        <div className="inline-actions">
          <button className="btn-soft" type="button" onClick={() => { void load() }}>Refresh</button>
          {tab === 'vouchers' ? <button className="btn-dark" type="button" onClick={openNew}>New voucher</button> : null}
        </div>
      </div>

      <div className="inline-actions mt">
        {TABS.map((item) => (
          <button
            key={item.id}
            className={tab === item.id ? 'chip is-on' : 'chip'}
            type="button"
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error ? <p className="sub mt">{error}</p> : null}
      {loading && !data ? <p className="sub mt">Loading…</p> : null}

      {data && tab === 'vouchers' ? (
        <>
          <article className="card mt">
            <h2>Vouchers</h2>
            <div className="table-wrap table-static">
              <table>
                <thead>
                  <tr>
                    <th>Code</th><th>Label</th><th>Discount</th><th>Min order</th><th>Used</th><th>Expires</th><th>State</th><th />
                  </tr>
                </thead>
                <tbody>
                  {data.vouchers.length === 0 ? (
                    <tr><td colSpan={8}>No vouchers yet. Create the first one.</td></tr>
                  ) : data.vouchers.map((voucher) => (
                    <tr key={voucher.id}>
                      <td><strong>{voucher.code}</strong></td>
                      <td>{voucher.label || '—'}</td>
                      <td>
                        {discountText(voucher)}
                        {voucher.maxDiscount != null ? <p className="sub">max ${voucher.maxDiscount.toFixed(2)}</p> : null}
                      </td>
                      <td>${voucher.minOrder.toFixed(2)}</td>
                      <td>{voucher.usedCount}{voucher.usageLimit != null ? ` / ${voucher.usageLimit}` : ''}</td>
                      <td>{dateText(voucher.expiresAt)}</td>
                      <td><span className={voucher.state === 'live' ? 'tag on' : 'tag off'}>{voucher.state.replace('_', ' ')}</span></td>
                      <td>
                        <button
                          className="btn-soft"
                          type="button"
                          onClick={() => { void setVoucherActive(voucher, !voucher.active) }}
                        >
                          {voucher.active ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>

          <article className="card mt">
            <h2>Recent redemptions</h2>
            <div className="table-wrap table-static">
              <table>
                <thead>
                  <tr><th>When</th><th>Code</th><th>Customer</th><th>Order</th><th>Discount</th></tr>
                </thead>
                <tbody>
                  {data.redemptions.length === 0 ? (
                    <tr><td colSpan={5}>No vouchers have been used yet.</td></tr>
                  ) : data.redemptions.map((row) => (
                    <tr key={row.id}>
                      <td>{dateText(row.createdAt)}</td>
                      <td>{row.code}</td>
                      <td>{row.customerName}</td>
                      <td>{row.orderNumber}</td>
                      <td>${row.amount.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </>
      ) : null}

      {data && tab === 'points' ? (
        <>
          <article className="card mt">
            <h2>Adjust customer points</h2>
            <p className="sub">Use this for a gift or a correction. A reason is always recorded.</p>
            <label className="field">Customer email
              <input
                type="email"
                value={adjust.email}
                onChange={(event) => setAdjust({ ...adjust, email: event.target.value })}
              />
            </label>
            <label className="field">Points (use a minus sign to remove)
              <input
                type="number"
                value={adjust.points}
                onChange={(event) => setAdjust({ ...adjust, points: event.target.value })}
              />
            </label>
            <label className="field">Reason
              <input
                value={adjust.reason}
                maxLength={120}
                onChange={(event) => setAdjust({ ...adjust, reason: event.target.value })}
              />
            </label>
            <button className="btn-dark" type="button" disabled={adjusting} onClick={() => { void submitAdjust() }}>
              {adjusting ? 'Saving…' : 'Apply adjustment'}
            </button>
          </article>

          <article className="card mt">
            <h2>Points ledger</h2>
            <div className="table-wrap table-static">
              <table>
                <thead>
                  <tr><th>When</th><th>Customer</th><th>Points</th><th>Reason</th><th>Order</th></tr>
                </thead>
                <tbody>
                  {data.ledger.length === 0 ? (
                    <tr><td colSpan={5}>No points activity yet.</td></tr>
                  ) : data.ledger.map((row) => (
                    <tr key={row.id}>
                      <td>{dateText(row.createdAt)}</td>
                      <td>{row.customerName}</td>
                      <td>{row.points > 0 ? `+${row.points}` : row.points}</td>
                      <td>{row.reason}</td>
                      <td>{row.orderNumber || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>

          <article className="card mt">
            <h2>Referrals</h2>
            <div className="table-wrap table-static">
              <table>
                <thead>
                  <tr><th>When</th><th>Referred by</th><th>New customer</th><th>Reward</th></tr>
                </thead>
                <tbody>
                  {data.referrals.length === 0 ? (
                    <tr><td colSpan={4}>No referrals yet.</td></tr>
                  ) : data.referrals.map((row) => (
                    <tr key={row.id}>
                      <td>{dateText(row.createdAt)}</td>
                      <td>{row.referrerName}</td>
                      <td>{row.refereeName}</td>
                      <td><span className={row.rewarded ? 'tag on' : 'tag off'}>{row.rewarded ? 'Paid' : 'Waiting for first delivery'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </>
      ) : null}

      {data && tab === 'rules' && rules ? (
        <article className="card mt">
          <h2>Loyalty rules</h2>
          <div className="control-row">
            <div>
              <strong>Loyalty rewards</strong>
              <p className="sub">Customers earn points on delivered orders and can redeem them for vouchers.</p>
            </div>
            <Toggle
              on={rules.loyaltyEnabled}
              label="Loyalty rewards"
              onClick={() => setRules({ ...rules, loyaltyEnabled: !rules.loyaltyEnabled })}
            />
          </div>
          <label className="field">Points earned per $1 spent on medicines
            <input type="number" min={0} step="0.1" value={rules.pointsPerCurrency} onChange={(event) => setRuleNumber('pointsPerCurrency', event.target.value)} />
          </label>
          <label className="field">Value of one point ($)
            <input type="number" min={0} step="0.01" value={rules.pointValue} onChange={(event) => setRuleNumber('pointValue', event.target.value)} />
          </label>
          <label className="field">Referral reward for the referrer (points)
            <input type="number" min={0} step="1" value={rules.referrerRewardPoints} onChange={(event) => setRuleNumber('referrerRewardPoints', event.target.value)} />
          </label>
          <label className="field">Welcome reward for the new customer (points)
            <input type="number" min={0} step="1" value={rules.refereeRewardPoints} onChange={(event) => setRuleNumber('refereeRewardPoints', event.target.value)} />
          </label>

          <div className="control-row">
            <div>
              <strong>BFP charges</strong>
              <p className="sub">Stays OFF until the business rules are approved. While OFF, no BFP charge is added to any order.</p>
            </div>
            <Toggle
              on={rules.bfpEnabled}
              label="BFP charges"
              onClick={() => setRules({ ...rules, bfpEnabled: !rules.bfpEnabled })}
            />
          </div>

          <button className="btn-dark" type="button" disabled={savingRules} onClick={() => { void saveRules() }}>
            {savingRules ? 'Saving…' : 'Save rules'}
          </button>
        </article>
      ) : null}

      <Modal
        open={open}
        title="New voucher"
        subtitle="Customers enter this code at checkout."
        onClose={() => setOpen(false)}
      >
        <label className="field">Code
          <input value={form.code} maxLength={32} onChange={(event) => setForm({ ...form, code: event.target.value })} />
        </label>
        <label className="field">Label (optional)
          <input value={form.label} maxLength={120} onChange={(event) => setForm({ ...form, label: event.target.value })} />
        </label>
        <label className="field">Type
          <select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as 'PERCENT' | 'FIXED' })}>
            <option value="PERCENT">Percentage off</option>
            <option value="FIXED">Fixed amount off</option>
          </select>
        </label>
        <label className="field">{form.kind === 'PERCENT' ? 'Percentage (1–100)' : 'Amount ($)'}
          <input type="number" min={0} step="0.01" value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} />
        </label>
        <label className="field">Minimum order ($)
          <input type="number" min={0} step="0.01" value={form.minOrder} onChange={(event) => setForm({ ...form, minOrder: event.target.value })} />
        </label>
        <label className="field">Maximum discount ($, optional)
          <input type="number" min={0} step="0.01" value={form.maxDiscount} onChange={(event) => setForm({ ...form, maxDiscount: event.target.value })} />
        </label>
        <label className="field">Total usage limit (optional)
          <input type="number" min={1} step="1" value={form.usageLimit} onChange={(event) => setForm({ ...form, usageLimit: event.target.value })} />
        </label>
        <label className="field">Uses per customer
          <input type="number" min={1} step="1" value={form.perCustomerLimit} onChange={(event) => setForm({ ...form, perCustomerLimit: event.target.value })} />
        </label>
        <label className="field">Starts (optional)
          <input type="datetime-local" value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} />
        </label>
        <label className="field">Expires (optional)
          <input type="datetime-local" value={form.expiresAt} onChange={(event) => setForm({ ...form, expiresAt: event.target.value })} />
        </label>
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn-dark" type="button" disabled={saving} onClick={() => { void saveVoucher() }}>
            {saving ? 'Saving…' : 'Create voucher'}
          </button>
        </div>
      </Modal>
    </>
  )
}
