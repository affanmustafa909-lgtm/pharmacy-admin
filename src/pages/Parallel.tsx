import { useEffect, useMemo, useState } from 'react'
import { useDashboard } from '../context/DashboardContext'
import { apiFetch } from '../services/http'
import { money, orderLabel } from '../lib/format'

type PosProduct = {
  id: string
  name: string
  sku: string
  barcode?: string
  price: number
  stock: number
  inStock: boolean
  unitLabel?: string
  category?: string
  brand?: string
}

type CartLine = { product: PosProduct; quantity: number }

export function ParallelPage() {
  const { snapshot, activeStoreId, notify, reload, go } = useDashboard()
  const pharmacies = snapshot?.pharmacies ?? []
  const [storeId, setStoreId] = useState(activeStoreId || pharmacies[0]?.id || '')
  const [channel, setChannel] = useState<'POS' | 'Speedy'>('Speedy')
  const [code, setCode] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [paymentLabel, setPaymentLabel] = useState('Cash')
  const [cart, setCart] = useState<CartLine[]>([])
  const [busy, setBusy] = useState(false)
  const [lastReceipt, setLastReceipt] = useState('')

  useEffect(() => {
    if (activeStoreId) setStoreId(activeStoreId)
  }, [activeStoreId])

  const total = useMemo(
    () => cart.reduce((sum, line) => sum + line.product.price * line.quantity, 0),
    [cart],
  )

  const incoming = useMemo(() => {
    const orders = snapshot?.orders ?? []
    return orders
      .filter((order) => {
        const storeMatch = !storeId || order.pharmacyId === storeId
        const pending = ['placed', 'preparing', 'ready_for_pickup'].includes(order.status)
        const channel = String(order.channel || 'Mobile app')
        const fromApp = /mobile|customer/i.test(channel) || channel === 'Mobile app'
        return storeMatch && pending && fromApp
      })
      .slice(0, 8)
  }, [snapshot?.orders, storeId])

  const customerAppNotices = useMemo(
    () =>
      (snapshot?.notices ?? []).filter(
        (notice) =>
          !notice.read &&
          (notice.kind === 'customer_app_order' || /customer app/i.test(notice.title) || /customer app/i.test(notice.body)),
      ),
    [snapshot?.notices],
  )

  function addProduct(product: PosProduct) {
    if (!product.inStock) {
      notify(`${product.name} is out of stock`)
      return
    }
    setCart((prev) => {
      const existing = prev.find((line) => line.product.id === product.id)
      if (existing) {
        return prev.map((line) =>
          line.product.id === product.id
            ? { ...line, quantity: Math.min(line.quantity + 1, product.stock) }
            : line,
        )
      }
      return [...prev, { product, quantity: 1 }]
    })
  }

  async function lookupCode() {
    const value = code.trim()
    if (!value) return notify('Scan or enter a barcode / SKU')
    if (!storeId) return notify('Select a pharmacy')
    setBusy(true)
    try {
      const payload = (await apiFetch(
        `/admin/pos/lookup?code=${encodeURIComponent(value)}&storeId=${encodeURIComponent(storeId)}`,
      )) as { product: PosProduct }
      addProduct(payload.product)
      setCode('')
      notify(`Added ${payload.product.name}`)
    } catch (error: unknown) {
      notify(error instanceof Error ? error.message : 'Lookup failed')
    } finally {
      setBusy(false)
    }
  }

  async function checkout() {
    if (!storeId) return notify('Select a pharmacy')
    if (!cart.length) return notify('Add at least one medicine')
    setBusy(true)
    try {
      const payload = (await apiFetch('/admin/pos/orders', {
        method: 'POST',
        body: JSON.stringify({
          storeId,
          channel,
          paymentLabel,
          customerName: customerName.trim() || undefined,
          items: cart.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
        }),
      })) as { order: { number: string; total: number } }
      setLastReceipt(`${payload.order.number} · ${money(payload.order.total)}`)
      setCart([])
      setCustomerName('')
      await reload()
      notify(`${channel} order ${payload.order.number} saved`)
    } catch (error: unknown) {
      notify(error instanceof Error ? error.message : 'Could not save POS order')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Counter Operations</h1>
          <p className="sub">Scan barcode or SKU, sell from this pharmacy’s inventory, and process Customer App orders.</p>
        </div>
        <div className="btn-row">
          {!activeStoreId ? (
            <select className="select" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
              <option value="">Select pharmacy</option>
              {pharmacies.map((store) => (
                <option key={store.id} value={store.id}>{store.name}</option>
              ))}
            </select>
          ) : (
            <span className="count-pill">{pharmacies.find((s) => s.id === storeId)?.name || 'Store'}</span>
          )}
          <button className={channel === 'Speedy' ? 'chip is-on' : 'chip'} type="button" onClick={() => setChannel('Speedy')}>Speedy</button>
          <button className={channel === 'POS' ? 'chip is-on' : 'chip'} type="button" onClick={() => setChannel('POS')}>POS</button>
        </div>
      </div>

      {customerAppNotices.length ? (
        <section className="card" style={{ marginBottom: 16, borderColor: '#f5a623' }}>
          <div className="block-head">
            <h2>Customer App orders</h2>
            <button className="btn-soft" type="button" onClick={() => go('orders')}>Open orders</button>
          </div>
          <ul className="list">
            {customerAppNotices.slice(0, 5).map((notice) => (
              <li key={notice.id}>
                <strong>{notice.title}</strong>
                <div className="sub">{notice.body}</div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="split-panel">
        <section className="card">
          <div className="block-head"><h2>{channel} sale</h2></div>
          <div className="btn-row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
            <input
              className="select"
              style={{ flex: '1 1 180px', minWidth: 0 }}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void lookupCode()
                }
              }}
              placeholder="Scan barcode / QR / SKU then Enter"
            />
            <button className="btn-dark" type="button" disabled={busy} onClick={() => void lookupCode()}>
              {busy ? '…' : 'Add'}
            </button>
          </div>
          <div className="btn-row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
            <input className="select" style={{ flex: '1 1 160px', minWidth: 0 }} value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Customer name (optional)" />
            <select className="select" value={paymentLabel} onChange={(e) => setPaymentLabel(e.target.value)}>
              <option>Cash</option>
              <option>Card</option>
              <option>JazzCash</option>
              <option>Easypaisa</option>
            </select>
          </div>
          {cart.length === 0 ? (
            <div className="empty">Cart is empty. Scan a medicine to start a Speedy Order.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Medicine</th>
                    <th>Qty</th>
                    <th>Price</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {cart.map((line) => (
                    <tr key={line.product.id}>
                      <td>
                        <strong>{line.product.name}</strong>
                        <div className="sub">{line.product.sku} · stock {line.product.stock}</div>
                      </td>
                      <td>
                        <input
                          className="select"
                          style={{ width: 72 }}
                          inputMode="numeric"
                          value={String(line.quantity)}
                          onChange={(e) => {
                            const qty = Math.max(1, Math.min(line.product.stock, Number(e.target.value) || 1))
                            setCart((prev) =>
                              prev.map((row) => (row.product.id === line.product.id ? { ...row, quantity: qty } : row)),
                            )
                          }}
                        />
                      </td>
                      <td>{money(line.product.price * line.quantity)}</td>
                      <td>
                        <button
                          className="btn-soft"
                          type="button"
                          onClick={() => setCart((prev) => prev.filter((row) => row.product.id !== line.product.id))}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="btn-row" style={{ marginTop: 16, justifyContent: 'space-between' }}>
            <strong>Total {money(total)}</strong>
            <button className="btn-dark" type="button" disabled={busy || !cart.length} onClick={() => void checkout()}>
              {busy ? 'Saving…' : `Complete ${channel} sale`}
            </button>
          </div>
          {lastReceipt ? <p className="sub mt">Last receipt: {lastReceipt}</p> : null}
        </section>

        <section className="card">
          <div className="block-head">
            <h2>Incoming pharmacy queue</h2>
            <button className="btn-soft" type="button" onClick={() => go('orders')}>All orders</button>
          </div>
          {incoming.length === 0 ? (
            <div className="empty">No open Customer App / desk orders for this pharmacy.</div>
          ) : (
            <ul className="list">
              {incoming.map((order) => (
                <li key={order.id}>
                  <strong>{order.id}</strong> · {order.customerName || 'Customer'}
                  <div className="sub">
                    {order.channel || 'Mobile app'} · {orderLabel(order.status)} · {money(order.total)} · {order.itemSummary}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="sub mt">Prescription photo requests stay under Photo Requests; use Orders to accept and update status.</p>
        </section>
      </div>
    </>
  )
}
