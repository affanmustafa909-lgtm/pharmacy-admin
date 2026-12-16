import { useEffect, useMemo, useState } from 'react'
import { Printer, ScanBarcode, ShoppingBag, Trash2 } from 'lucide-react'
import { CameraScanButton } from '../components/BarcodeTools'
import { useDashboard } from '../context/DashboardContext'
import { money } from '../lib/format'
import { apiFetch } from '../services/http'

interface PosCartLine {
  productId: string
  name: string
  sku: string
  unitPrice: number
  quantity: number
  maxStock: number
  rxRequired: boolean
}

interface CompletedPosOrder {
  id: string
  number: string
  channel: string
  total: number
  paymentLabel: string
  paymentStatus?: string
  storeName: string
  items: Array<{
    name: string
    sku: string
    quantity: number
    unitPrice: number
    lineTotal: number
  }>
}

interface PosKhataAccount {
  id: string
  customerName: string
  phone: string
  creditLimit: number
  currentBalance: number
  availableCredit: number
  status: 'active' | 'suspended'
}

export function POSBillingPage() {
  const { snapshot, activeStoreId, reload, notify } = useDashboard()
  const stores = snapshot?.pharmacies.filter((p) => p.status === 'active') ?? []
  const [storeId, setStoreId] = useState(activeStoreId || stores[0]?.id || '')
  const effectiveStoreId = activeStoreId || storeId || stores[0]?.id || ''

  const [barcode, setBarcode] = useState('')
  const [search, setSearch] = useState('')
  const [lookingUp, setLookingUp] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [paymentLabel, setPaymentLabel] = useState('Cash')
  const [khataAccounts, setKhataAccounts] = useState<PosKhataAccount[]>([])
  const [creditAccountId, setCreditAccountId] = useState('')
  const [cart, setCart] = useState<PosCartLine[]>([])
  const [lastOrder, setLastOrder] = useState<CompletedPosOrder | null>(null)

  useEffect(() => {
    if (paymentLabel !== 'Credit / Khata' || !effectiveStoreId) return
    let cancelled = false
    apiFetch(`/admin/erp/khata/accounts?storeId=${encodeURIComponent(effectiveStoreId)}&status=active&limit=100`)
      .then((res) => {
        if (cancelled) return
        const items = (res as { items: PosKhataAccount[] }).items ?? []
        setKhataAccounts(items)
        setCreditAccountId((prev) => (items.some((a) => a.id === prev) ? prev : items[0]?.id ?? ''))
      })
      .catch(() => {
        if (!cancelled) setKhataAccounts([])
      })
    return () => {
      cancelled = true
    }
  }, [paymentLabel, effectiveStoreId])

  const selectedKhata = khataAccounts.find((a) => a.id === creditAccountId) ?? null

  const storeMeds = useMemo(() => {
    const meds = snapshot?.medicines ?? []
    const q = search.trim().toLowerCase()
    return meds
      .filter((m) => (!effectiveStoreId || m.storeId === effectiveStoreId) && m.stock > 0 && !m.held)
      .filter((m) => !q || `${m.name} ${m.brand} ${m.sku} ${m.barcode ?? ''}`.toLowerCase().includes(q))
      .slice(0, 24)
  }, [snapshot?.medicines, effectiveStoreId, search])

  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0),
    [cart],
  )

  function addLine(item: {
    id: string
    name: string
    sku: string
    price: number
    stock: number
    rxRequired: boolean
  }) {
    if (item.stock <= 0) {
      notify(`${item.name} is out of stock`)
      return
    }
    setCart((prev) => {
      const existing = prev.find((p) => p.productId === item.id)
      if (existing) {
        if (existing.quantity >= item.stock) {
          notify(`Only ${item.stock} unit(s) available for ${item.name}`)
          return prev
        }
        return prev.map((p) =>
          p.productId === item.id ? { ...p, quantity: p.quantity + 1 } : p,
        )
      }
      return [
        ...prev,
        {
          productId: item.id,
          name: item.name,
          sku: item.sku,
          unitPrice: item.price,
          quantity: 1,
          maxStock: item.stock,
          rxRequired: item.rxRequired,
        },
      ]
    })
  }

  async function lookupBarcode(overrideCode?: string) {
    const code = (overrideCode ?? barcode).trim()
    if (!code) return
    if (!effectiveStoreId) {
      notify('Select a pharmacy branch first')
      return
    }
    setLookingUp(true)
    try {
      const res = (await apiFetch(
        `/admin/pos/lookup?code=${encodeURIComponent(code)}&storeId=${encodeURIComponent(effectiveStoreId)}`,
      )) as {
        product: {
          id: string
          name: string
          sku: string
          price: number
          stock: number
          inStock: boolean
          rxRequired: boolean
        }
      }
      if (!res.product.inStock) {
        notify(`${res.product.name} is out of stock or expired`)
        return
      }
      addLine(res.product)
      setBarcode('')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Medicine not found')
    } finally {
      setLookingUp(false)
    }
  }

  async function completeSale() {
    if (!effectiveStoreId) {
      notify('Select a pharmacy branch first')
      return
    }
    if (!cart.length) {
      notify('Add at least one medicine to the bill')
      return
    }
    const isCredit = paymentLabel === 'Credit / Khata'
    if (isCredit) {
      if (!selectedKhata) {
        notify('Select a customer Khata account')
        return
      }
      if (subtotal > selectedKhata.availableCredit) {
        notify(`Bill (${money(subtotal)}) exceeds available credit (${money(selectedKhata.availableCredit)})`)
        return
      }
    }
    setSubmitting(true)
    try {
      const res = (await apiFetch('/admin/pos/orders', {
        method: 'POST',
        body: JSON.stringify({
          storeId: effectiveStoreId,
          channel: 'POS',
          paymentLabel,
          creditAccountId: isCredit ? selectedKhata?.id : undefined,
          requestId: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          customerName: isCredit ? selectedKhata?.customerName : customerName.trim() || undefined,
          customerPhone: isCredit ? selectedKhata?.phone : customerPhone.trim() || undefined,
          items: cart.map((line) => ({ productId: line.productId, quantity: line.quantity })),
        }),
      })) as { order: CompletedPosOrder }
      setLastOrder(res.order)
      setCart([])
      setCustomerName('')
      setCustomerPhone('')
      notify(`POS bill ${res.order.number} completed`)
      if (isCredit) {
        const refreshed = (await apiFetch(
          `/admin/erp/khata/accounts?storeId=${encodeURIComponent(effectiveStoreId)}&status=active&limit=100`,
        )) as { items: PosKhataAccount[] }
        setKhataAccounts(refreshed.items ?? [])
      }
      await reload()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not complete POS sale')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="erp-stack">
      <div className="erp-page-head no-print">
        <div>
          <h1 className="erp-h1">POS Billing</h1>
          <p className="erp-sub">
            Walk-in counter billing connected to live store inventory, FEFO batches, and receipt printing.
          </p>
        </div>
        {!activeStoreId ? (
          <select
            className="select"
            value={effectiveStoreId}
            onChange={(e) => {
              setStoreId(e.target.value)
              setCart([])
            }}
            aria-label="POS Branch"
          >
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      <div className="split-panel">
        <div className="card no-print">
          <div className="toolbar">
            <div className="erp-search-box" style={{ flex: '1 1 200px' }}>
              <ScanBarcode size={16} />
              <input
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void lookupBarcode()
                  }
                }}
                placeholder="Scan barcode or SKU & press Enter..."
              />
            </div>
            <button type="button" className="primary" onClick={() => void lookupBarcode()} disabled={lookingUp}>
              {lookingUp ? 'Checking…' : 'Add by Code'}
            </button>
            <CameraScanButton
              onDetected={(code) => {
                setBarcode(code)
                void lookupBarcode(code)
              }}
            />
          </div>

          <div className="toolbar">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search in-stock medicines by name, brand, or SKU..."
            />
          </div>

          <div className="erp-module-grid" style={{ marginTop: 8 }}>
            {storeMeds.map((med) => (
              <button
                key={med.id}
                type="button"
                className="erp-module-card"
                onClick={() => addLine(med)}
              >
                <div className="erp-module-top">
                  <strong>{med.name}</strong>
                  {med.rxRequired ? <span className="erp-badge erp-badge-amber">Rx</span> : null}
                </div>
                <span className="sub">
                  {med.sku} · Stock: {med.stock}
                </span>
                <strong style={{ color: '#0f766e', fontSize: 14 }}>{money(med.price)}</strong>
              </button>
            ))}
            {!storeMeds.length ? <div className="empty">No matching in-stock medicines.</div> : null}
          </div>
        </div>

        <div className="card">
          <div className="block-head no-print">
            <h2>
              <ShoppingBag size={16} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              Current Bill
            </h2>
            {cart.length ? (
              <button type="button" className="ghost-btn" onClick={() => setCart([])}>
                Clear
              </button>
            ) : null}
          </div>

          {cart.length ? (
            <>
              <div className="table-wrap mt no-print">
                <table>
                  <thead>
                    <tr>
                      <th>Medicine</th>
                      <th>Qty</th>
                      <th>Price</th>
                      <th>Total</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {cart.map((line) => (
                      <tr key={line.productId}>
                        <td>
                          <strong>{line.name}</strong>
                          <div className="sub">{line.sku}</div>
                        </td>
                        <td>
                          <input
                            type="number"
                            min={1}
                            max={line.maxStock}
                            value={line.quantity}
                            onChange={(e) => {
                              const next = Math.max(1, Math.min(line.maxStock, Number(e.target.value) || 1))
                              setCart((prev) =>
                                prev.map((p) => (p.productId === line.productId ? { ...p, quantity: next } : p)),
                              )
                            }}
                            style={{ width: 64 }}
                          />
                        </td>
                        <td>{money(line.unitPrice)}</td>
                        <td><strong>{money(line.unitPrice * line.quantity)}</strong></td>
                        <td>
                          <button
                            type="button"
                            className="ghost-btn"
                            aria-label="Remove item"
                            onClick={() =>
                              setCart((prev) => prev.filter((p) => p.productId !== line.productId))
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="form-grid mt no-print">
                <label>
                  Customer name (optional)
                  <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Walk-in Customer" />
                </label>
                <label>
                  Phone (optional)
                  <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="03xx-xxxxxxx" />
                </label>
                <label>
                  Payment method
                  <select value={paymentLabel} onChange={(e) => setPaymentLabel(e.target.value)}>
                    <option value="Cash">Cash</option>
                    <option value="Card">Card</option>
                    <option value="JazzCash">JazzCash</option>
                    <option value="Easypaisa">Easypaisa</option>
                    <option value="Credit / Khata">Credit / Khata</option>
                  </select>
                </label>
              </div>

              {paymentLabel === 'Credit / Khata' ? (
                <div
                  className="mt no-print"
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    border: '1px solid var(--line)',
                    background: '#f8fafc',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <label>
                    Customer Khata Account
                    <select value={creditAccountId} onChange={(e) => setCreditAccountId(e.target.value)}>
                      <option value="">Choose active Khata account…</option>
                      {khataAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.customerName} ({a.phone}) · Avail: {money(a.availableCredit)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {selectedKhata ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 13 }}>
                      <span>
                        Outstanding: <strong>{money(selectedKhata.currentBalance)}</strong>
                      </span>
                      <span>
                        Credit Limit: <strong>{money(selectedKhata.creditLimit)}</strong>
                      </span>
                      <span style={{ color: subtotal > selectedKhata.availableCredit ? '#b91c1c' : '#0f766e' }}>
                        Available: <strong>{money(selectedKhata.availableCredit)}</strong>
                      </span>
                    </div>
                  ) : (
                    <div className="sub">Create an active Khata account in Khata / Credit if none appear.</div>
                  )}
                  {selectedKhata && subtotal > selectedKhata.availableCredit ? (
                    <div className="sub" style={{ color: '#b91c1c', fontWeight: 600 }}>
                      Bill total ({money(subtotal)}) exceeds available credit ({money(selectedKhata.availableCredit)}).
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="block-head mt no-print" style={{ paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                <div>
                  <span className="sub">Grand Total</span>
                  <div style={{ fontSize: 22, fontWeight: 800, color: '#0f766e' }}>{money(subtotal)}</div>
                </div>
                <button
                  type="button"
                  className="btn-dark"
                  disabled={submitting}
                  onClick={() => void completeSale()}
                >
                  {submitting ? 'Processing…' : 'Complete POS Sale'}
                </button>
              </div>
            </>
          ) : (
            <div className="empty mt no-print">Scan a barcode or click any medicine to start billing.</div>
          )}

          {lastOrder ? (
            <div className="scan-detail-section mt print-area">
              <div className="block-head">
                <div>
                  <strong>Receipt · {lastOrder.number}</strong>
                  <div className="sub">
                    {lastOrder.storeName} · {lastOrder.paymentLabel} · {lastOrder.channel}
                  </div>
                </div>
                <button type="button" className="ghost-btn no-print" onClick={() => window.print()}>
                  <Printer size={14} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                  Print Receipt
                </button>
              </div>
              <div className="table-wrap mt">
                <table>
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Qty</th>
                      <th>Rate</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lastOrder.items.map((item, idx) => (
                      <tr key={`${item.sku}-${idx}`}>
                        <td>{item.name}</td>
                        <td>{item.quantity}</td>
                        <td>{money(item.unitPrice)}</td>
                        <td>{money(item.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="block-head mt">
                <strong>
                  {lastOrder.paymentStatus === 'unpaid' || lastOrder.paymentLabel === 'Credit / Khata'
                    ? 'Credit / Unpaid Total'
                    : 'Paid Total'}
                </strong>
                <strong>{money(lastOrder.total)}</strong>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
