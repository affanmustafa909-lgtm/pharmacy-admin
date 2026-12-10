import { useEffect, useMemo, useState } from 'react'
import { HealthTab, QuoteCard, RewardsTab, StoreDetails, StorePicker, TrackingPanel, storeAvailability, type PortalStore, type PrescriptionQuote } from './PortalExtras'
import { API_BASE } from '../services/http'
import LocationPicker from './LocationPicker'

const TOKEN_KEY = 'hera-customer-token'
const USER_KEY = 'hera-customer-user'
const DARK_KEY = 'hera-customer-dark'

// Dark mode inverts the page colours; images and the map are inverted back so they look natural.
// The focus outline and reduced-motion rules improve keyboard and accessibility support.
const PORTAL_CSS = `
  .hera-dark { filter: invert(1) hue-rotate(180deg); }
  .hera-dark img, .hera-dark canvas, .hera-dark iframe, .hera-dark .leaflet-container { filter: invert(1) hue-rotate(180deg); }
  .hera-portal button:focus-visible, .hera-portal input:focus-visible, .hera-portal select:focus-visible { outline: 3px solid #1f7a4d; outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { .hera-portal * { animation: none !important; transition: none !important; } }
`

// The catalog route prefix is defined in the backend entry file.
// The page tries these prefixes until one works.
const CATALOG_PREFIXES = ['/catalog', '', '/mobile', '/customer', '/store']
let catalogPrefix: string | null = null

// The prescription route prefix is resolved the same way.
const RX_PREFIXES = ['/prescriptions', '/customer/prescriptions', '/mobile/prescriptions', '/rx']
let rxPrefix: string | null = null

interface CustomerOrder {
  id: string
  storeId?: string
  items?: { productId: string; name: string; quantity: number }[]
  total: number
  status: string
  storeName: string
  deliveryType: string
  paymentLabel: string
  createdAt: string
  itemCount: number
}

type StoreItem = PortalStore

// The exact catalog product shape is unknown, so fields are kept optional.
interface ProductItem {
  id: string
  storeId?: string
  name: string
  brand?: string
  genericName?: string
  strength?: string
  category?: string
  imageUrl?: string
  price: number
  unitLabel?: string
  stock?: number
  inStock?: boolean
  rxRequired?: boolean
  expired?: boolean
  matchLabel?: string
  matchTier?: string
}

interface MyPrescription {
  number: string
  status: string
  storeName: string
  customerNote: string
  notes: string
  scannedText: string
  verifiedItems: { name: string; approvedQty?: number; quantity?: string }[]
  submittedAt: string
  quote?: PrescriptionQuote
}

type CartLine = { product: ProductItem; quantity: number }
type Tab = 'medicines' | 'cart' | 'orders' | 'prescriptions' | 'scan' | 'rewards' | 'health'

const SELECTED_STORE_KEY = 'hera-customer-selected-store'

type IdentifyResult = {
  identified: {
    product: ProductItem
    formulaVerified: boolean
    formula: string
    strength: string
    dosageForm: string
  } | null
  exactAlternatives: ProductItem[]
  relatedAlternatives: ProductItem[]
  message: string
  safetyNote: string
  formulaVerified: boolean
}
type Quote = { total: number; productSubtotal: number; deliveryCharge: number; serviceCharge: number; bfpCharge: number; discount: number; promoCode?: string | null; etaMinutes?: number }

class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function customerFetch(path: string, init: RequestInit = {}) {
  const token = sessionStorage.getItem(TOKEN_KEY)
  if (!token) {
    window.location.href = '/customer-login'
    throw new ApiError('Sign in required', 401)
  }
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(init.headers as Record<string, string> | undefined),
  }
  // Browser must set multipart boundary itself for FormData uploads.
  if (!isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  })
  if (response.status === 401) {
    sessionStorage.removeItem(TOKEN_KEY)
    window.location.href = '/customer-login'
    throw new ApiError('Sign in required', 401)
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    console.error('API error', path, response.status, data)
    const detail = [data.message || 'Request failed', `[${response.status}${data.code ? ' ' + data.code : ''} ${init.method ?? 'GET'} ${path}]`].join(' ')
    throw new ApiError(detail, response.status)
  }
  return data
}

async function catalogFetch(path: string) {
  if (catalogPrefix !== null) return customerFetch(`${catalogPrefix}${path}`)
  let last: unknown
  for (const prefix of CATALOG_PREFIXES) {
    try {
      const data = await customerFetch(`${prefix}${path}`)
      catalogPrefix = prefix
      return data
    } catch (err) {
      last = err
      if (!(err instanceof ApiError) || err.status !== 404) throw err
    }
  }
  throw last instanceof Error ? last : new Error('Catalog route not found')
}

// For photo uploads the browser sets Content-Type for FormData.
async function rxRequest(path: string, init: RequestInit = {}) {
  const token = sessionStorage.getItem(TOKEN_KEY)
  if (!token) {
    window.location.href = '/customer-login'
    throw new ApiError('Sign in required', 401)
  }
  const isForm = init.body instanceof FormData
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (!isForm) headers['Content-Type'] = 'application/json'
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers })
  if (response.status === 401) {
    sessionStorage.removeItem(TOKEN_KEY)
    window.location.href = '/customer-login'
    throw new ApiError('Sign in required', 401)
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new ApiError(data.message || 'Request failed', response.status)
  return data
}

async function rxFetch(path: string, init: RequestInit = {}) {
  if (rxPrefix !== null) return rxRequest(`${rxPrefix}${path}`, init)
  let last: unknown
  for (const prefix of RX_PREFIXES) {
    try {
      const data = await rxRequest(`${prefix}${path}`, init)
      rxPrefix = prefix
      return data
    } catch (err) {
      last = err
      if (!(err instanceof ApiError) || err.status !== 404) throw err
    }
  }
  throw last instanceof Error ? last : new Error('Prescription route not found')
}

const RX_STATUS: Record<string, string> = {
  pending: 'Pending review',
  needs_clearer_photo: 'Needs a clearer photo',
  approved: 'Verified',
  dispensed: 'Dispensed',
  rejected: 'Rejected',
}

const MAX_RX_BYTES = 5 * 1024 * 1024

const card = { background: 'white', padding: 20, marginBottom: 15, borderRadius: 12 } as const
/** Resolves a product image path from the backend into a full URL. */
function productImageSrc(imageUrl?: string) {
  const trimmed = (imageUrl ?? '').trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed
  return `${API_BASE}${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}`
}

const btn = { padding: '8px 14px', borderRadius: 8, border: 'none', cursor: 'pointer' } as const
const green = { ...btn, background: '#1f7a4d', color: 'white' } as const

export function CustomerApp() {
  const [tab, setTab] = useState<Tab>('medicines')
  const [stores, setStores] = useState<StoreItem[]>([])
  const [storeId, setStoreId] = useState('')
  const [products, setProducts] = useState<ProductItem[]>([])
  const [orders, setOrders] = useState<CustomerOrder[]>([])
  const [cart, setCart] = useState<CartLine[]>([])
  const [search, setSearch] = useState('')
  const [deliveryType, setDeliveryType] = useState<'standard' | 'express' | 'pickup'>('standard')
  const [paymentLabel, setPaymentLabel] = useState('Cash on Delivery')
  const [address, setAddress] = useState('')
  const [addressId, setAddressId] = useState('')
  // The store the cart belongs to. Browsing another store never changes it.
  const [cartStoreId, setCartStoreId] = useState('')
  const [promoCode, setPromoCode] = useState('')
  const [promoError, setPromoError] = useState('')
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem(DARK_KEY) === '1'
    } catch {
      return false
    }
  })
  const toggleDark = () => {
    setDark(current => {
      try {
        localStorage.setItem(DARK_KEY, current ? '0' : '1')
      } catch {
        /* storage unavailable */
      }
      return !current
    })
  }
  const [trackingOrder, setTrackingOrder] = useState('')
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [quote, setQuote] = useState<Quote | null>(null)
  const [loading, setLoading] = useState(true)
  const [placing, setPlacing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [cardOpen, setCardOpen] = useState(false)
  const [cardPhase, setCardPhase] = useState<'form' | 'processing' | 'success' | 'failed'>('form')
  const [cardholderName, setCardholderName] = useState('')
  const [cardNumber, setCardNumber] = useState('')
  const [cardExpiry, setCardExpiry] = useState('')
  const [cardCvv, setCardCvv] = useState('')
  const [cardError, setCardError] = useState('')
  const [cardTxn, setCardTxn] = useState<{ id: string; transactionId: string; amount: number } | null>(null)
  const [payIdempotency, setPayIdempotency] = useState(() => `webpay_${Date.now()}`)

  // Prescriptions
  const [rxList, setRxList] = useState<MyPrescription[]>([])
  const [rxStoreId, setRxStoreId] = useState('')
  const [rxFile, setRxFile] = useState<File | null>(null)
  const [rxNote, setRxNote] = useState('')
  const [rxText, setRxText] = useState('')
  const [rxBusy, setRxBusy] = useState(false)
  const [rxError, setRxError] = useState('')

  // Scan / OCR / alternatives
  const [scanText, setScanText] = useState('')
  const [scanQuery, setScanQuery] = useState('')
  const [ocrHint, setOcrHint] = useState('')
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null)
  const [ocrLoading, setOcrLoading] = useState(false)
  const [identifyLoading, setIdentifyLoading] = useState(false)
  const [identifyError, setIdentifyError] = useState('')
  const [identifyResult, setIdentifyResult] = useState<IdentifyResult | null>(null)

  const user = useMemo(() => {
    try {
      return JSON.parse(sessionStorage.getItem(USER_KEY) || '{}') as { name?: string }
    } catch {
      return {}
    }
  }, [])

  async function loadOrders() {
    const data = await customerFetch('/orders/mine')
    setOrders(data.orders || [])
  }

  const [deliveryCodes, setDeliveryCodes] = useState<Record<string, string>>({})

  async function loadDeliveryCodes() {
    const data = await customerFetch('/notifications/mine')
    const codes: Record<string, string> = {}
    // Notifications arrive newest first, so keep the first code found per order
    for (const item of data.notifications || []) {
      const orderNumber = item.data?.orderNumber
      if (item.type === 'delivery_otp' && orderNumber && !codes[orderNumber]) codes[orderNumber] = item.body
    }
    setDeliveryCodes(codes)
  }

  async function refreshOrders() {
    setError('')
    try {
      await Promise.all([loadOrders(), loadDeliveryCodes()])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not refresh orders')
    }
  }

  useEffect(() => {
    if (tab === 'orders') void refreshOrders()
  }, [tab])

  async function loadRx() {
    try {
      const data = await rxFetch('/mine')
      setRxList(data.prescriptions || [])
      setRxError('')
    } catch (err) {
      setRxError(err instanceof Error ? err.message : 'Could not load prescriptions')
    }
  }

  useEffect(() => {
    async function init() {
      setLoading(true)
      setError('')
      try {
        const data = await catalogFetch('/stores')
        const list: StoreItem[] = data.stores || []
        setStores(list)
        if (list[0]) {
          let saved = ''
          try {
            saved = localStorage.getItem(SELECTED_STORE_KEY) ?? ''
          } catch {
            saved = ''
          }
          const first = list.find(item => item.id === saved) ?? list[0]
          setStoreId(first.id)
          setRxStoreId(first.id)
        }
        await loadOrders()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Something went wrong')
      } finally {
        setLoading(false)
      }
      await loadRx()
    }
    void init()
  }, [])

  useEffect(() => {
    if (!storeId) return
    async function loadProducts() {
      setError('')
      try {
        const data = await catalogFetch(`/products?storeId=${encodeURIComponent(storeId)}&q=${encodeURIComponent(search)}`)
        setProducts(data.products || [])
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load medicines')
      }
    }
    const timer = setTimeout(() => void loadProducts(), 250)
    return () => clearTimeout(timer)
  }, [storeId, search, refreshKey])

  const cartTotal = cart.reduce((sum, l) => sum + l.product.price * l.quantity, 0)
  const cartCount = cart.reduce((sum, l) => sum + l.quantity, 0)

  // Fetch the final checkout total (with delivery and service charges) from the backend
  useEffect(() => {
    if (cart.length === 0 || !cartStoreId) {
      setQuote(null)
      return
    }
    customerFetch('/orders/quote', {
      method: 'POST',
      body: JSON.stringify({
        storeId: cartStoreId,
        deliveryType,
        promoCode: promoCode.trim() || undefined,
        addressId: deliveryType === 'pickup' ? undefined : addressId || undefined,
        items: cart.map(l => ({ productId: l.product.id, quantity: l.quantity })),
      }),
    })
      .then(result => {
        setQuote(result)
        setPromoError('')
      })
      .catch(err => {
        setQuote(null)
        setPromoError(promoCode.trim() && err instanceof Error ? err.message : '')
      })
  }, [cart, cartStoreId, deliveryType, addressId, promoCode])

  // Browsing a different store never touches the cart; it is only emptied when the customer adds from another store.
  function changeStore(id: string) {
    setStoreId(id)
    setDetailsOpen(false)
    try {
      localStorage.setItem(SELECTED_STORE_KEY, id)
    } catch {
      // Saving the choice is optional
    }
  }

  // Puts the items of a past order back into the cart, using current catalog data.
  async function reorder(order: CustomerOrder) {
    setError('')
    setNotice('')
    if (!order.storeId || !order.items || order.items.length === 0) {
      setError('This order cannot be reordered.')
      return
    }
    if (cart.length > 0 && !window.confirm('Reordering replaces the items currently in your cart. Continue?')) return
    try {
      const data = await catalogFetch(`/products?storeId=${encodeURIComponent(order.storeId)}&q=`)
      const available: ProductItem[] = data.products || []
      const lines: CartLine[] = []
      const skipped: string[] = []
      for (const item of order.items) {
        const product = available.find(candidate => candidate.id === item.productId)
        const unavailable = !product || product.expired === true || product.inStock === false || (product.stock !== undefined && product.stock <= 0)
        if (unavailable) {
          skipped.push(item.name)
          continue
        }
        const quantity = product.stock !== undefined ? Math.min(item.quantity, product.stock) : item.quantity
        lines.push({ product, quantity })
      }
      if (lines.length === 0) {
        setError('None of these medicines are available right now.')
        return
      }
      setCart(lines)
      setCartStoreId(order.storeId)
      changeStore(order.storeId)
      setTab('cart')
      setNotice(skipped.length > 0 ? `Added to cart. Not available right now: ${skipped.join(', ')}.` : 'Items added to your cart.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reorder')
    }
  }

  const cartStoreName = stores.find(item => item.id === cartStoreId)?.name ?? ''

  function addToCart(product: ProductItem) {
    setNotice('')
    if (cart.length > 0 && cartStoreId && cartStoreId !== storeId) {
      const message = `Your cart has items from ${cartStoreName || 'another store'}. Adding this medicine will empty the cart. Continue?`
      if (!window.confirm(message)) return
      setCart([{ product, quantity: 1 }])
      setCartStoreId(storeId)
      return
    }
    setCartStoreId(storeId)
    setCart(prev => {
      const found = prev.find(l => l.product.id === product.id)
      if (found) return prev.map(l => (l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l))
      return [...prev, { product, quantity: 1 }]
    })
  }

  function changeQty(id: string, delta: number) {
    setCart(prev => prev.map(l => (l.product.id === id ? { ...l, quantity: l.quantity + delta } : l)).filter(l => l.quantity > 0))
  }

  const isCardPayment = /debit card|credit card/i.test(paymentLabel)
  const cardMethod = /credit/i.test(paymentLabel) ? 'credit_card' : 'debit_card'

  function openCardPay() {
    setCardOpen(true)
    setCardPhase('form')
    setCardError('')
    setCardTxn(null)
    setPayIdempotency(`webpay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)
  }

  async function simulateAndPlace() {
    const amount = quote?.total ?? cartTotal
    if (!cardholderName.trim() || cardNumber.replace(/\D/g, '').length < 13 || !/^\d{2}\/\d{2}$/.test(cardExpiry.trim()) || cardCvv.replace(/\D/g, '').length < 3) {
      setCardError('Enter valid cardholder name, number, expiry (MM/YY), and CVV')
      return
    }
    setCardPhase('processing')
    setCardError('')
    try {
      const payment = await customerFetch('/payments/simulate', {
        method: 'POST',
        body: JSON.stringify({
          amount,
          method: cardMethod,
          cardholderName: cardholderName.trim(),
          cardNumber,
          expiry: cardExpiry.trim(),
          cvv: cardCvv,
          idempotencyKey: payIdempotency,
        }),
      })
      if (payment.status !== 'succeeded') {
        setCardPhase('failed')
        setCardError(payment.failureMessage || 'Payment failed')
        setPayIdempotency(`webpay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)
        return
      }
      setCardTxn({ id: payment.id, transactionId: payment.transactionId, amount: payment.amount })
      setCardPhase('success')
      await placeOrderWithPayment(payment.id, payment.transactionId)
    } catch (err) {
      setCardPhase('failed')
      setCardError(err instanceof Error ? err.message : 'Payment could not be processed')
      setPayIdempotency(`webpay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)
    }
  }

  async function placeOrderWithPayment(paymentTransactionId?: string, transactionId?: string) {
    setError('')
    setPlacing(true)
    try {
      const result = await customerFetch('/orders', {
        method: 'POST',
        body: JSON.stringify({
          storeId: cartStoreId,
          deliveryType,
          promoCode: promoCode.trim() || undefined,
          paymentLabel,
          paymentStatus:
            paymentTransactionId || !/cash on delivery|^cod$/i.test(paymentLabel)
              ? 'paid'
              : 'unpaid',
          paymentTransactionId,
          addressLine: deliveryType === 'pickup' ? '' : address.trim(),
          addressId: deliveryType === 'pickup' ? undefined : addressId || undefined,
          items: cart.map(l => ({ productId: l.product.id, quantity: l.quantity })),
        }),
      })
      setCart([])
      setCartStoreId('')
      setPromoCode('')
      setAddress('')
      setAddressId('')
      setCardOpen(false)
      setNotice(
        transactionId || result.transactionId
          ? `Order ${result.id} paid · ${transactionId || result.transactionId}`
          : `Order ${result.id} placed successfully!`,
      )
      await loadOrders()
      setRefreshKey(k => k + 1)
      setTab('orders')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not place order')
      if (paymentTransactionId) setCardError(err instanceof Error ? err.message : 'Order could not be confirmed after payment')
    } finally {
      setPlacing(false)
    }
  }

  async function placeOrder() {
    if (cart.length === 0) return
    if (deliveryType !== 'pickup' && !address.trim()) {
      setError('Please select your location on the map and click "Confirm location"')
      return
    }
    if (isCardPayment) {
      openCardPay()
      return
    }
    await placeOrderWithPayment()
  }

  async function cancelOrder(id: string) {
    if (!window.confirm('Cancel this order?')) return
    setError('')
    try {
      await customerFetch(`/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
      setNotice(`Order ${id} cancelled`)
      await loadOrders()
      setRefreshKey(k => k + 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel order')
    }
  }

  function pickRxFile(file: File | null) {
    if (!file) {
      setRxFile(null)
      return
    }
    if (!file.type.startsWith('image/')) {
      setRxError('Please choose an image file')
      return
    }
    if (file.size > MAX_RX_BYTES) {
      setRxError('Image is too large (max 5 MB)')
      return
    }
    setRxError('')
    setRxFile(file)
  }

  async function uploadPrescription() {
    if (rxBusy) return
    if (!rxStoreId) {
      setRxError('Choose a store')
      return
    }
    if (!rxFile) {
      setRxError('Choose a prescription photo')
      return
    }
    setRxBusy(true)
    setRxError('')
    setNotice('')
    try {
      const form = new FormData()
      form.append('storeId', rxStoreId)
      form.append('image', rxFile)
      if (rxNote.trim()) form.append('customerNote', rxNote.trim())
      if (rxText.trim()) form.append('scannedText', rxText.trim())
      const result = await rxFetch('', { method: 'POST', body: form })
      setNotice(`Prescription ${result.prescription?.number ?? ''} uploaded. The pharmacist will review it.`)
      setRxFile(null)
      setRxNote('')
      setRxText('')
      await loadRx()
    } catch (err) {
      setRxError(err instanceof Error ? err.message : 'Could not upload the prescription')
    } finally {
      setRxBusy(false)
    }
  }

  async function replaceRxPhoto(number: string, file: File | null) {
    if (!file || rxBusy) return
    if (!file.type.startsWith('image/') || file.size > MAX_RX_BYTES) {
      setRxError('Choose an image up to 5 MB')
      return
    }
    setRxBusy(true)
    setRxError('')
    try {
      const form = new FormData()
      form.append('image', file)
      await rxFetch(`/${encodeURIComponent(number)}/replace-image`, { method: 'POST', body: form })
      setNotice(`New photo sent for ${number}.`)
      await loadRx()
    } catch (err) {
      setRxError(err instanceof Error ? err.message : 'Could not replace the photo')
    } finally {
      setRxBusy(false)
    }
  }

  function logout() {
    sessionStorage.removeItem(TOKEN_KEY)
    sessionStorage.removeItem(USER_KEY)
    window.location.href = '/customer-login'
  }

  async function runIdentify(override?: { query?: string; scannedText?: string }) {
    if (!storeId) {
      setIdentifyError('Choose a pharmacy first')
      return
    }
    const nextQuery = (override?.query ?? scanQuery).trim()
    const nextScan = (override?.scannedText ?? scanText).trim()
    if (!nextScan && !nextQuery) {
      setIdentifyError('Upload a scan image, paste extracted OCR text, or enter a medicine name')
      return
    }
    setIdentifyLoading(true)
    setIdentifyError('')
    setIdentifyResult(null)
    try {
      const data = (await customerFetch('/catalog/scan/identify', {
        method: 'POST',
        body: JSON.stringify({
          storeId,
          scannedText: nextScan || undefined,
          query: nextQuery || undefined,
        }),
      })) as IdentifyResult
      setIdentifyResult(data)
    } catch (err) {
      setIdentifyError(err instanceof Error ? err.message : 'Could not identify medicine')
    } finally {
      setIdentifyLoading(false)
    }
  }

  async function runScanUpload(file: File | null) {
    if (!file) return
    if (!storeId) {
      setIdentifyError('Choose a pharmacy first')
      return
    }
    setOcrLoading(true)
    setIdentifyLoading(true)
    setIdentifyError('')
    setIdentifyResult(null)
    setOcrHint('')
    setOcrConfidence(null)
    try {
      const form = new FormData()
      form.append('image', file)
      form.append('storeId', storeId)
      const data = (await customerFetch('/catalog/scan/analyze', {
        method: 'POST',
        body: form,
      })) as IdentifyResult & {
        ocr?: { text?: string; medicineHint?: string; confidence?: number | null }
      }
      const extracted = (data.ocr?.text || '').trim()
      setScanText(extracted)
      setOcrHint(data.ocr?.medicineHint || '')
      setOcrConfidence(
        typeof data.ocr?.confidence === 'number' ? data.ocr.confidence : null,
      )
      if (data.ocr?.medicineHint) setScanQuery(data.ocr.medicineHint)
      setIdentifyResult(data)
    } catch (err) {
      setIdentifyError(err instanceof Error ? err.message : 'Could not read this image')
      setIdentifyResult(null)
    } finally {
      setOcrLoading(false)
      setIdentifyLoading(false)
    }
  }

  const tabBtn = (id: Tab, label: string) => (
    <button onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined} style={{ ...btn, background: tab === id ? '#1f7a4d' : '#e3e8e4', color: tab === id ? 'white' : '#222' }}>
      {label}
    </button>
  )

  const soldOut = (p: ProductItem) => p.expired === true || p.inStock === false || (p.stock !== undefined && p.stock <= 0)
  const soldLabel = (p: ProductItem) => (p.expired === true ? 'Expired' : 'Out of stock')

  return (
    <main className={`hera-portal${dark ? ' hera-dark' : ''}`} lang="en" style={{ padding: 30, fontFamily: 'Arial', background: '#f5f7f5', minHeight: '100vh' }}>
      <style>{PORTAL_CSS}</style>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>hera. Customer Portal{user.name ? ` - ${user.name}` : ''}</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={toggleDark} style={btn} aria-pressed={dark} aria-label="Toggle dark mode">{dark ? 'Light mode' : 'Dark mode'}</button>
          <button onClick={logout} style={btn}>Logout</button>
        </div>
      </header>

      <nav aria-label="Portal sections" style={{ display: 'flex', gap: 10, margin: '10px 0 20px' }}>
        {tabBtn('medicines', 'Medicines')}
        {tabBtn('scan', 'Scan / Alternatives')}
        {tabBtn('cart', `Cart (${cartCount})`)}
        {tabBtn('orders', 'My Orders')}
        {tabBtn('prescriptions', 'Prescriptions')}
        {tabBtn('rewards', 'Rewards')}
        {tabBtn('health', 'Reminders & family')}
      </nav>

      {loading && <p role="status">Loading...</p>}
      {error && <p role="alert" style={{ color: 'red' }}>{error}</p>}
      {notice && <p role="status" style={{ color: '#1f7a4d' }}>{notice}</p>}

      {tab === 'medicines' && !loading && (
        <section>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
            <StorePicker stores={stores} value={storeId} onChange={changeStore} onDetails={() => setDetailsOpen(open => !open)} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search medicines..." style={{ flex: 1, minWidth: 220, maxWidth: 400, padding: 12 }} />
          </div>
          {detailsOpen && stores.find(item => item.id === storeId) && (
            <StoreDetails
              store={stores.find(item => item.id === storeId)!}
              loadProducts={async id => (await catalogFetch(`/products?storeId=${encodeURIComponent(id)}&q=`)).products || []}
              onClose={() => setDetailsOpen(false)}
            />
          )}
          {cart.length > 0 && cartStoreId && cartStoreId !== storeId && (
            <p style={{ background: '#fff4d6', padding: 10, borderRadius: 8 }}>
              Your cart still belongs to {cartStoreName || 'another store'}. Adding a medicine here will replace it.
            </p>
          )}
          {stores.find(item => item.id === storeId) && !storeAvailability(stores.find(item => item.id === storeId)!).open && (
            <p style={{ color: '#b42318' }}>This store cannot take orders right now: {storeAvailability(stores.find(item => item.id === storeId)!).label}</p>
          )}
          {stores.length === 0 && <p>No open stores found. The store must be active and open in the admin panel.</p>}
          {products.length === 0 && stores.length > 0 && <p>No medicines found in this store.</p>}
          {products.map(p => (
            <article key={p.id} style={{ ...card, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              {productImageSrc(p.imageUrl) ? (
                <img src={productImageSrc(p.imageUrl)} alt={`${p.name} pack`} loading="lazy" style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 10, flexShrink: 0 }} />
              ) : (
                <div aria-hidden="true" style={{ width: 84, height: 84, borderRadius: 10, background: '#eef2ef', color: '#777', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, flexShrink: 0 }}>No photo</div>
              )}
              <div style={{ flex: 1 }}>
                <h3 style={{ margin: 0 }}>{p.name} {p.strength}</h3>
                <p style={{ margin: '4px 0' }}>{[p.brand, p.genericName, p.category].filter(Boolean).join(' • ')}</p>
                <p style={{ margin: '4px 0' }}>
                  ${Number(p.price).toFixed(2)} {p.unitLabel ? `/ ${p.unitLabel}` : ''}
                  {p.rxRequired ? ' • Prescription required' : ''}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => {
                    const query = p.name
                    const scannedText = `Medicine: ${p.name}`
                    setScanQuery(query)
                    setScanText(scannedText)
                    setTab('scan')
                    void runIdentify({ query, scannedText })
                  }}
                  style={btn}
                >
                  Alternatives
                </button>
                <button onClick={() => addToCart(p)} disabled={soldOut(p)} style={green}>
                  {soldOut(p) ? soldLabel(p) : 'Add to cart'}
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      {tab === 'scan' && !loading && (
        <section>
          <div style={card}>
            <h2 style={{ marginTop: 0 }}>Medicine scan / same-formula lookup</h2>
            <p style={{ color: '#555' }}>
              Upload a prescription or label photo for OCR, or paste real extracted text / a medicine name.
              Hera matches the active ingredient (generic name) and lists verified same-formula alternatives —
              never placeholder OCR text.
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
              <select value={storeId} onChange={e => changeStore(e.target.value)} style={{ padding: 12 }}>
                {stores.map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <input
                value={scanQuery}
                onChange={e => setScanQuery(e.target.value)}
                placeholder="Medicine name (optional if OCR text is set)"
                style={{ flex: 1, minWidth: 220, padding: 12 }}
              />
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
              <input
                type="file"
                accept="image/*"
                disabled={ocrLoading || identifyLoading}
                onChange={e => {
                  const file = e.target.files?.[0] ?? null
                  e.target.value = ''
                  void runScanUpload(file)
                }}
              />
              {ocrLoading ? <span style={{ color: '#555' }}>Extracting text from image…</span> : null}
            </div>
            <textarea
              value={scanText}
              onChange={e => setScanText(e.target.value)}
              rows={5}
              style={{ width: '100%', padding: 12, marginBottom: 12, boxSizing: 'border-box' }}
              placeholder="OCR text appears here after upload — or paste extracted prescription text"
            />
            {ocrHint ? (
              <p style={{ marginTop: 0, color: '#555', fontSize: 13 }}>
                Medicine hint from OCR: <strong>{ocrHint}</strong>
                {ocrConfidence != null ? ` · confidence ${ocrConfidence.toFixed(0)}%` : ''}
              </p>
            ) : null}
            <button onClick={() => void runIdentify()} disabled={identifyLoading || ocrLoading} style={green}>
              {identifyLoading && !ocrLoading ? 'Identifying…' : 'Identify & find alternatives'}
            </button>
            {identifyError ? <p style={{ color: 'red' }}>{identifyError}</p> : null}
          </div>

          {identifyResult ? (
            <>
              <article style={card}>
                <h3 style={{ marginTop: 0 }}>Identified medicine</h3>
                {identifyResult.identified ? (
                  <>
                    <p style={{ margin: '4px 0' }}>
                      <strong>{identifyResult.identified.product.name}</strong>
                      {' · '}
                      ${Number(identifyResult.identified.product.price).toFixed(2)}
                    </p>
                    <p style={{ margin: '4px 0', color: '#555' }}>
                      {[
                        identifyResult.identified.formula && `Formula: ${identifyResult.identified.formula}`,
                        identifyResult.identified.strength,
                        identifyResult.identified.dosageForm,
                        identifyResult.identified.product.brand,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <button
                      style={green}
                      onClick={() => addToCart(identifyResult.identified!.product)}
                      disabled={soldOut(identifyResult.identified.product)}
                    >
                      Add identified to cart
                    </button>
                  </>
                ) : (
                  <p>{identifyResult.message || 'No match found.'}</p>
                )}
                <p style={{ marginTop: 12, fontSize: 13, color: '#666' }}>{identifyResult.safetyNote}</p>
              </article>

              <article style={card}>
                <h3 style={{ marginTop: 0 }}>Same formula / Alternatives</h3>
                {identifyResult.message ? <p style={{ color: '#666' }}>{identifyResult.message}</p> : null}
                {[...identifyResult.exactAlternatives, ...identifyResult.relatedAlternatives].length === 0 ? (
                  <p>No alternatives listed.</p>
                ) : (
                  [...identifyResult.exactAlternatives, ...identifyResult.relatedAlternatives].map(p => (
                    <div
                      key={p.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 0',
                        borderTop: '1px solid #e6ebe7',
                      }}
                    >
                      <div>
                        <strong>{p.name}</strong>
                        <p style={{ margin: '4px 0', color: '#555' }}>
                          {[p.brand, p.genericName, p.strength, p.unitLabel, p.matchLabel].filter(Boolean).join(' · ')}
                        </p>
                        <p style={{ margin: 0 }}>
                          ${Number(p.price).toFixed(2)} · {soldOut(p) ? soldLabel(p) : 'In stock'}
                        </p>
                      </div>
                      <button onClick={() => addToCart(p)} disabled={soldOut(p)} style={green}>
                        {soldOut(p) ? soldLabel(p) : 'Add'}
                      </button>
                    </div>
                  ))
                )}
              </article>
            </>
          ) : null}
        </section>
      )}

      {tab === 'cart' && (
        <section>
          {cart.length === 0 && <p>Your cart is empty.</p>}
          {cart.length > 0 && cartStoreName && <p>Ordering from <strong>{cartStoreName}</strong></p>}
          {cart.map(l => (
            <article key={l.product.id} style={{ ...card, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0 }}>{l.product.name}</h3>
                <p style={{ margin: '4px 0' }}>Store: {cartStoreName || '—'}</p>
                <p style={{ margin: '4px 0' }}>${(l.product.price * l.quantity).toFixed(2)}</p>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button onClick={() => changeQty(l.product.id, -1)} style={btn}>-</button>
                <strong>{l.quantity}</strong>
                <button onClick={() => changeQty(l.product.id, 1)} style={btn}>+</button>
              </div>
            </article>
          ))}

          {cart.length > 0 && (
            <div style={card}>
              <h3>Checkout</h3>
              <p>
                <label>
                  Delivery{' '}
                  <select value={deliveryType} onChange={e => setDeliveryType(e.target.value as typeof deliveryType)}>
                    <option value="standard">Standard delivery</option>
                    <option value="express">Express delivery</option>
                    <option value="pickup">Store pickup</option>
                  </select>
                </label>
              </p>
              <p>
                <label>
                  Payment{' '}
                  <select value={paymentLabel} onChange={e => setPaymentLabel(e.target.value)}>
                    <option>Cash on Delivery</option>
                    <option>Debit Card</option>
                    <option>Credit Card</option>
                  </select>
                </label>
              </p>
              {deliveryType !== 'pickup' && (
                <LocationPicker request={customerFetch} onSaved={(id, line) => { setAddressId(id); setAddress(line) }} />
              )}
              <p>
                <label>
                  Promo or voucher code{' '}
                  <input value={promoCode} onChange={e => setPromoCode(e.target.value.toUpperCase())} placeholder="Optional" style={{ padding: 8 }} />
                </label>
              </p>
              {promoError && <p style={{ color: 'red' }} role="alert">{promoError}</p>}
              {quote ? (
                <div>
                  <p style={{ margin: '4px 0' }}>Products: ${quote.productSubtotal.toFixed(2)}</p>
                  <p style={{ margin: '4px 0' }}>Delivery: ${quote.deliveryCharge.toFixed(2)}</p>
                  <p style={{ margin: '4px 0' }}>Service: ${quote.serviceCharge.toFixed(2)}</p>
                  {quote.bfpCharge > 0 && <p style={{ margin: '4px 0' }}>BFP: ${quote.bfpCharge.toFixed(2)}</p>}
                  {quote.discount > 0 && <p style={{ margin: '4px 0' }}>Discount{quote.promoCode ? ` (${quote.promoCode})` : ''}: -${quote.discount.toFixed(2)}</p>}
                  <p><strong>Total: ${quote.total.toFixed(2)}</strong></p>
                </div>
              ) : (
                <p><strong>Subtotal: ${cartTotal.toFixed(2)}</strong></p>
              )}
              <button onClick={() => void placeOrder()} disabled={placing} style={green}>
                {placing ? 'Placing order...' : isCardPayment ? 'Pay with card' : 'Place Order'}
              </button>
            </div>
          )}

          {cardOpen && (
            <div style={{ ...card, border: '2px solid #1f7a4d' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0 }}>Card payment · TEST MODE</h3>
                <button type="button" style={btn} onClick={() => setCardOpen(false)}>Close</button>
              </div>
              <p style={{ color: '#9a6700', fontWeight: 700 }}>No real money is charged. Use test cards only.</p>
              {cardPhase === 'form' || cardPhase === 'failed' ? (
                <>
                  <p><strong>Total: ${(quote?.total ?? cartTotal).toFixed(2)}</strong></p>
                  <label style={{ display: 'block', marginTop: 8 }}>Cardholder Name
                    <input value={cardholderName} onChange={e => setCardholderName(e.target.value)} style={{ width: '100%', padding: 10, marginTop: 4 }} />
                  </label>
                  <label style={{ display: 'block', marginTop: 8 }}>Card Number
                    <input value={cardNumber} onChange={e => setCardNumber(e.target.value)} placeholder="4111 1111 1111 1111" style={{ width: '100%', padding: 10, marginTop: 4 }} />
                  </label>
                  <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
                    <label style={{ flex: 1 }}>Expiry (MM/YY)
                      <input value={cardExpiry} onChange={e => setCardExpiry(e.target.value)} placeholder="12/30" style={{ width: '100%', padding: 10, marginTop: 4 }} />
                    </label>
                    <label style={{ flex: 1 }}>CVV
                      <input value={cardCvv} onChange={e => setCardCvv(e.target.value)} placeholder="123" style={{ width: '100%', padding: 10, marginTop: 4 }} />
                    </label>
                  </div>
                  <p style={{ fontSize: 13, color: '#555' }}>
                    Success: 4111111111111111 · Decline: 4000000000000002 · Expiry 12/30 · CVV 123
                  </p>
                  {cardError ? <p style={{ color: '#b42318' }}>{cardError}</p> : null}
                  <button type="button" style={green} disabled={placing} onClick={() => void simulateAndPlace()}>
                    {cardPhase === 'failed' ? 'Retry payment' : 'Pay Now'}
                  </button>
                </>
              ) : null}
              {cardPhase === 'processing' ? <p>Processing payment…</p> : null}
              {cardPhase === 'success' ? (
                <div>
                  <p style={{ color: '#1f7a4d', fontWeight: 700 }}>Payment Successful</p>
                  {cardTxn ? <p>Transaction {cardTxn.transactionId} · ${cardTxn.amount.toFixed(2)}</p> : null}
                  {placing ? <p>Confirming order…</p> : null}
                  {cardError ? <p style={{ color: '#b42318' }}>{cardError}</p> : null}
                </div>
              ) : null}
            </div>
          )}
        </section>
      )}

      {tab === 'orders' && !loading && (
        <section>
          <button onClick={() => void refreshOrders()} style={btn}>Refresh orders</button>
          {orders.length === 0 && <p>You have not placed any orders yet.</p>}
          {orders.map(order => (
            <article key={order.id} style={card}>
              <h3>Order #{order.id}</h3>
              <p>Store: {order.storeName}</p>
              <p>Items: {order.itemCount}</p>
              <p>Total: ${order.total.toFixed(2)}</p>
              <p>Status: {order.status}</p>
              {order.status === 'out_for_delivery' && deliveryCodes[order.id] && (
                <p style={{ padding: 10, background: '#fff4d6', borderRadius: 8 }}><strong>{deliveryCodes[order.id]}</strong></p>
              )}
              <p>Delivery: {order.deliveryType}</p>
              <p>Payment: {order.paymentLabel}</p>
              <p>{new Date(order.createdAt).toLocaleString()}</p>
              {order.status === 'placed' && (
                <button onClick={() => cancelOrder(order.id)} style={btn}>Cancel order</button>
              )}{' '}
              {order.items && order.items.length > 0 && (
                <button onClick={() => void reorder(order)} style={btn}>Reorder</button>
              )}{' '}
              {order.status !== 'cancelled' && (
                <button onClick={() => setTrackingOrder(trackingOrder === order.id ? '' : order.id)} style={btn}>
                  {trackingOrder === order.id ? 'Hide tracking' : 'Track order'}
                </button>
              )}
              {trackingOrder === order.id && <TrackingPanel orderNumber={order.id} request={customerFetch} />}
            </article>
          ))}
        </section>
      )}

      {tab === 'prescriptions' && !loading && (
        <section>
          <div style={card}>
            <h3>Upload a prescription</h3>
            <p>
              <label>
                Store{' '}
                <select value={rxStoreId} onChange={e => setRxStoreId(e.target.value)} style={{ padding: 8 }}>
                  {stores.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </label>
            </p>
            <p>
              <input type="file" accept="image/*" onChange={e => pickRxFile(e.target.files?.[0] ?? null)} />
            </p>
            <input
              value={rxNote}
              onChange={e => setRxNote(e.target.value)}
              placeholder="Note for the pharmacist (optional)"
              style={{ width: '100%', padding: 12, margin: '4px 0 8px', boxSizing: 'border-box' }}
            />
            <textarea
              value={rxText}
              onChange={e => setRxText(e.target.value)}
              placeholder="Text written on the prescription (optional, helps the pharmacist)"
              rows={3}
              style={{ width: '100%', padding: 12, margin: '0 0 12px', boxSizing: 'border-box' }}
            />
            {rxError && <p style={{ color: 'red' }}>{rxError}</p>}
            <button onClick={uploadPrescription} disabled={rxBusy} style={green}>
              {rxBusy ? 'Uploading...' : 'Upload prescription'}
            </button>
          </div>

          <h3>My prescriptions</h3>
          {rxList.length === 0 && <p>You have not uploaded any prescriptions yet.</p>}
          {rxList.map(item => (
            <article key={item.number} style={card}>
              <h3 style={{ margin: 0 }}>{item.number}</h3>
              <p style={{ margin: '4px 0' }}>Store: {item.storeName}</p>
              <p style={{ margin: '4px 0' }}><strong>Status: {RX_STATUS[item.status] ?? item.status}</strong></p>
              {item.notes && <p style={{ margin: '4px 0' }}>Pharmacist note: {item.notes}</p>}
              {item.verifiedItems.length > 0 && (
                <p style={{ margin: '4px 0' }}>
                  Verified: {item.verifiedItems.map(v => `${v.name} x${v.approvedQty ?? v.quantity ?? ''}`).join(', ')}
                </p>
              )}
              <p style={{ margin: '4px 0' }}>{new Date(item.submittedAt).toLocaleString()}</p>
              {item.quote && <QuoteCard number={item.number} quote={item.quote} request={customerFetch} onChanged={() => void loadRx()} />}
              {item.status === 'needs_clearer_photo' && (
                <p>
                  <label>
                    Upload a clearer photo{' '}
                    <input type="file" accept="image/*" onChange={e => void replaceRxPhoto(item.number, e.target.files?.[0] ?? null)} />
                  </label>
                </p>
              )}
            </article>
          ))}
        </section>
      )}
      {tab === 'rewards' && !loading && <RewardsTab request={customerFetch} />}
      {tab === 'health' && !loading && <HealthTab request={customerFetch} />}
    </main>
  )
}