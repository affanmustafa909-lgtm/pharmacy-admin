import { useEffect, useMemo, useState, type SyntheticEvent } from 'react'
import { Eye, Pause, Plus, RotateCw, Shield, ShoppingBag, Bell, Pencil, Trash2, PackagePlus, ImagePlus } from 'lucide-react'
import { Modal } from '../components/Modal'
import { ProductImport } from '../components/ProductImport'
import { Toggle } from '../components/Toggle'
import { useDashboard } from '../context/DashboardContext'
import { money } from '../lib/format'
import { normalizeExpiry } from '../lib/expiry'
import { expiryLabel, expiryState, formatExpiry } from '../lib/expiry-Status'
import { hashQuery } from '../nav'
import { API_BASE, apiFetch, prefetchGet } from '../services/http'
import type { Medicine } from '../types'

type FormulaAlternative = {
  id: string
  name: string
  brand?: string
  genericName?: string
  strength?: string
  unitLabel?: string
  price: number
  inStock?: boolean
  stock?: number
  matchLabel?: string
  matchTier?: string
  storeName?: string
}

interface StockMove {
  id: string
  quantity: number
  reason: string
  note: string
  orderNumber: string
  staffName: string
  createdAt: string
}

const REASON_LABEL: Record<string, string> = {
  restock: 'Restock',
  order_fulfillment: 'Order deduction',
  cancellation_release: 'Cancellation release',
  damage: 'Damage',
  expiry: 'Expired write-off',
  manual_adjustment: 'Manual adjustment',
  import: 'Import',
  opening_balance: 'Opening balance',
  purchase_receive: 'Purchase received',
  transfer_out: 'Transfer out',
  transfer_in: 'Transfer in',
}

function StockHistory({ productId, stock, onChanged }: { productId: string; stock: number; onChanged: () => void }) {
  const [rows, setRows] = useState<StockMove[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [qty, setQty] = useState('')
  const [reason, setReason] = useState('restock')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  async function load() {
    try {
      const data = (await apiFetch(`/admin/stock/${productId}/history`)) as { movements: StockMove[] }
      setRows(data.movements)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load stock history')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [productId, stock])

  async function adjust() {
    const quantity = Number(qty)
    if (!Number.isInteger(quantity) || quantity === 0) {
      setError('Enter a whole number (not 0)')
      return
    }
    if (note.trim().length < 3) {
      setError('Add a short reason')
      return
    }
    setSaving(true)
    setError('')
    try {
      await apiFetch(`/admin/stock/${productId}/adjust`, {
        method: 'POST',
        body: JSON.stringify({ quantity, reason, note: note.trim() }),
      })
      setQty('')
      setNote('')
      onChanged()
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not adjust stock')
    } finally {
      setSaving(false)
    }
  }

  const shown = rows.filter((row) => filter === 'all' || row.reason === filter)

  return (
    <section className="card" style={{ marginTop: 16 }}>
      <div className="block-head">
        <h2>Stock history</h2>
        <select className="select" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="History type">
          <option value="all">All movements</option>
          {Object.entries(REASON_LABEL).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
      </div>

      <div className="btn-row" style={{ marginBottom: 12 }}>
        <select className="select" value={reason} onChange={(event) => setReason(event.target.value)} aria-label="Adjustment type">
          <option value="restock">Restock (+)</option>
          <option value="damage">Damage (-)</option>
          <option value="expiry">Expired write-off (-)</option>
          <option value="manual_adjustment">Manual adjustment (+ or -)</option>
        </select>
        <input className="select" style={{ width: 110 }} value={qty} onChange={(event) => setQty(event.target.value)} placeholder="Quantity" inputMode="numeric" />
        <input className="select" style={{ minWidth: 220 }} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Reason (required)" />
        <button className="btn-dark" type="button" disabled={saving} onClick={() => void adjust()}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
      {error ? <p style={{ color: '#d92d20' }}>{error}</p> : null}

      {loading ? (
        <div className="empty">Loading history…</div>
      ) : shown.length === 0 ? (
        <div className="empty">No stock movements yet.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Qty</th>
                <th>Reason</th>
                <th>Staff</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.id}>
                  <td>{new Date(row.createdAt).toLocaleString()}</td>
                  <td>{REASON_LABEL[row.reason] ?? row.reason}</td>
                  <td style={{ color: row.quantity < 0 ? '#d92d20' : '#1f7a4d', fontWeight: 600 }}>
                    {row.quantity > 0 ? `+${row.quantity}` : row.quantity}
                  </td>
                  <td>{[row.note, row.orderNumber].filter(Boolean).join(' · ') || '—'}</td>
                  <td>{row.staffName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

const CATEGORY_OPTIONS = ['Medicines', 'Vitamins', 'Supplements', 'Devices']

const MAX_IMAGE_BYTES = 5 * 1024 * 1024

function pad(n: number) {
  return String(n).padStart(2, '0')
}

function toIsoDate(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function todayIso() {
  return toIsoDate(new Date())
}

/** Converts any supported expiry format (YYYY-MM-DD or MM/YY) to YYYY-MM-DD for the date input. */
function expiryToIso(value?: string) {
  return normalizeExpiry(value) ?? ''
}

/** Same expiry rule as the Overview page (see lib/expiryStatus.ts). */
function expiryInfo(value?: string | null): { state: 'expired' | 'soon' | 'ok'; label: string } {
  const state = expiryState(value)
  return {
    state: state === 'expired' ? 'expired' : state === 'soon' ? 'soon' : 'ok',
    label: expiryLabel(value),
  }
}

/** Expiry alerts only count medicines that still have stock (same as the Overview page). */
function alertState(item: { stock: number; expiry?: string | null }) {
  return item.stock > 0 ? expiryInfo(item.expiry).state : 'ok'
}

function productImageSrc(imageUrl?: string) {
  if (!imageUrl) return ''
  const trimmed = imageUrl.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed
  const path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return `${API_BASE}${path}`
}

/** Soft placeholder when a product photo file is missing. */
const PRODUCT_IMG_FALLBACK =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80">
      <rect width="80" height="80" rx="12" fill="#E8F7F3"/>
      <text x="40" y="46" text-anchor="middle" font-family="Segoe UI,sans-serif" font-size="18" font-weight="700" fill="#0F766E">Rx</text>
    </svg>`,
  )

function onProductImgError(event: SyntheticEvent<HTMLImageElement>) {
  const img = event.currentTarget
  if (img.dataset.fallbackApplied === '1') return
  img.dataset.fallbackApplied = '1'
  img.src = PRODUCT_IMG_FALLBACK
}

const emptyForm = () => ({
  storeId: '',
  name: '',
  brand: 'hera.',
  companyId: '',
  genericName: '',
  strength: '',
  category: 'Medicines',
  categoryId: '',
  customCategory: '',
  barcode: '',
  price: '',
  unitLabel: '30 tablets',
  stock: '',
  sku: '',
  description: '',
  batch: '',
  expiry: '',
  rxRequired: false,
  onlineSale: true,
  imageUrl: '',
})

export function MedicinesPage() {
  const { snapshot, updateMedicine, createMedicine, deactivateMedicine, deleteMedicine, restock, notify, reload, activeStoreId, activeStore } = useDashboard()
  const presetStore = hashQuery('store')
  const allMedicines = snapshot?.medicines ?? []
  const pharmacies = snapshot?.pharmacies ?? []
  const threshold = snapshot?.settings.lowStockThreshold ?? 0

  const [storeFilter, setStoreFilter] = useState(activeStoreId || presetStore || 'all')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(allMedicines[0]?.id ?? null)

  useEffect(() => {
    if (activeStoreId) setStoreFilter(activeStoreId)
    else if (presetStore) setStoreFilter(presetStore)
  }, [activeStoreId, presetStore])
  const [flipped, setFlipped] = useState(false)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [originalExpiry, setOriginalExpiry] = useState('')
  const [saving, setSaving] = useState(false)
  const [restocking, setRestocking] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [restockOpen, setRestockOpen] = useState(false)
  const [restockQty, setRestockQty] = useState('10')
  const [pendingImage, setPendingImage] = useState<File | null>(null)
  const [imageEditOpen, setImageEditOpen] = useState(false)
  const [categories, setCategories] = useState<string[]>(CATEGORY_OPTIONS)
  const [categoryItems, setCategoryItems] = useState<{ id: string; name: string }[]>([])
  const [companies, setCompanies] = useState<{ id: string; name: string; code?: string }[]>([])
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [companyFilter, setCompanyFilter] = useState('all')
  const [lookupCode, setLookupCode] = useState('')
  const [lookupBusy, setLookupBusy] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [newCompanyName, setNewCompanyName] = useState('')
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'low' | 'out' | 'expiring' | 'expired'>('all')
  const [sortBy, setSortBy] = useState<'name_asc' | 'name_desc' | 'stock_asc' | 'stock_desc' | 'price_asc' | 'price_desc'>('name_asc')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<25 | 50 | 100>(25)
  const [pagedItems, setPagedItems] = useState<Medicine[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [pageLoading, setPageLoading] = useState(false)
  const [pageError, setPageError] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)
  const [formulaAlts, setFormulaAlts] = useState<FormulaAlternative[]>([])
  const [formulaLoading, setFormulaLoading] = useState(false)
  const [formulaError, setFormulaError] = useState('')
  const [formulaMessage, setFormulaMessage] = useState('')
  const [formulaSafety, setFormulaSafety] = useState('')
  const [formulaName, setFormulaName] = useState('')
  const editing = editingId !== null

  const buildProductsQuery = useMemo(() => {
    return (targetPage: number) => {
      const params = new URLSearchParams({
        page: String(targetPage),
        pageSize: String(pageSize),
        sort: sortBy,
      })
      if (storeFilter !== 'all') params.set('storeId', storeFilter)
      if (categoryFilter !== 'all') params.set('category', categoryFilter)
      if (companyFilter !== 'all') params.set('company', companyFilter)
      if (stockFilter !== 'all') params.set('stockFilter', stockFilter)
      if (search.trim()) params.set('q', search.trim())
      return `/admin/products?${params.toString()}`
    }
  }, [pageSize, sortBy, storeFilter, categoryFilter, companyFilter, stockFilter, search])

  useEffect(() => {
    setPage(1)
  }, [storeFilter, categoryFilter, companyFilter, stockFilter, search, sortBy, pageSize])

  useEffect(() => {
    let cancel = false
    setPageLoading(true)
    setPageError('')
    const path = buildProductsQuery(page)
    void apiFetch(path)
      .then((payload) => {
        if (cancel) return
        const res = payload as {
          items?: Medicine[]
          total?: number
          pages?: number
          page?: number
        }
        const items = res.items ?? []
        const pages = Math.max(1, res.pages ?? 1)
        setPagedItems(items)
        setTotalCount(res.total ?? items.length)
        setTotalPages(pages)
        setPageError('')
        if (page < pages) {
          void prefetchGet(buildProductsQuery(page + 1))
        }
      })
      .catch((err: unknown) => {
        if (cancel) return
        setPagedItems([])
        setPageError(err instanceof Error ? err.message : 'Could not load medicines')
      })
      .finally(() => {
        if (!cancel) setPageLoading(false)
      })
    return () => {
      cancel = true
    }
  }, [buildProductsQuery, page, refreshTick])

  const medicines = pagedItems

  const index = Math.max(0, medicines.findIndex((item) => item.id === selectedId))
  const medicine = medicines.find((item) => item.id === selectedId) ?? medicines[0]

  useEffect(() => {
    apiFetch('/admin/categories')
      .then((payload) => {
        const data = payload as { categories: string[]; items?: { id: string; name: string }[] }
        setCategories(data.categories?.length ? data.categories : CATEGORY_OPTIONS)
        setCategoryItems(data.items ?? [])
      })
      .catch(() => setCategories(CATEGORY_OPTIONS))
    apiFetch('/admin/companies')
      .then((payload) => {
        const data = payload as { items?: { id: string; name: string; code?: string }[]; companies?: { id: string; name: string }[] }
        setCompanies(data.items ?? data.companies ?? [])
      })
      .catch(() => setCompanies([]))
  }, [allMedicines.length])

  useEffect(() => {
    setFlipped(false)
  }, [selectedId])

  useEffect(() => {
    if (!medicines.length) {
      setSelectedId(null)
      return
    }
    if (!selectedId || !medicines.some((item) => item.id === selectedId)) {
      setSelectedId(medicines[0].id)
    }
  }, [medicines, selectedId])

  useEffect(() => {
    if (!medicine?.id) {
      setFormulaAlts([])
      return
    }
    let cancel = false
    setFormulaLoading(true)
    setFormulaError('')
    const params = new URLSearchParams()
    if (medicine.storeId) params.set('storeId', medicine.storeId)
    void apiFetch(`/catalog/products/${encodeURIComponent(medicine.id)}/alternatives?${params}`)
      .then((payload) => {
        if (cancel) return
        const data = payload as {
          exactAlternatives?: FormulaAlternative[]
          relatedAlternatives?: FormulaAlternative[]
          message?: string
          safetyNote?: string
          identified?: { formula?: string }
        }
        setFormulaAlts([...(data.exactAlternatives ?? []), ...(data.relatedAlternatives ?? [])])
        setFormulaMessage(data.message ?? '')
        setFormulaSafety(data.safetyNote ?? '')
        setFormulaName(data.identified?.formula ?? medicine.genericName ?? '')
      })
      .catch((error: unknown) => {
        if (cancel) return
        setFormulaAlts([])
        setFormulaError(error instanceof Error ? error.message : 'Could not load alternatives')
      })
      .finally(() => {
        if (!cancel) setFormulaLoading(false)
      })
    return () => {
      cancel = true
    }
  }, [medicine?.id, medicine?.storeId, medicine?.genericName])

  if (!snapshot) {
    return <div className="empty">Loading medicines…</div>
  }

  const low = medicines.filter((item) => item.lowStockAlerts && item.stock > 0 && item.stock <= threshold)
  const expiredCount = medicines.filter((item) => alertState(item) === 'expired').length
  const expiringCount = medicines.filter((item) => alertState(item) === 'soon').length
  const storeMeds = allMedicines.filter((item) => storeFilter === 'all' || item.storeId === storeFilter)
  const alertOut = storeMeds.filter((item) => item.stock <= 0)
  const alertLow = storeMeds.filter((item) => item.lowStockAlerts && item.stock > 0 && item.stock <= threshold)
  const alertSoon = storeMeds.filter((item) => alertState(item) === 'soon')
  const alertExpired = storeMeds.filter((item) => alertState(item) === 'expired')
  const alertTiles = [
    { key: 'out' as const, label: 'Out of stock', list: alertOut },
    { key: 'low' as const, label: 'Low stock', list: alertLow },
    { key: 'expiring' as const, label: 'Expiring soon', list: alertSoon },
    { key: 'expired' as const, label: 'Expired', list: alertExpired },
  ]
  const scopeName = activeStore?.name ?? (storeFilter === 'all' ? 'All stores' : pharmacies.find((p) => p.id === storeFilter)?.name ?? '—')

  function selectMedicine(id: string) {
    setSelectedId(id)
    setFlipped(false)
  }

  function validImage(file: File) {
    if (!file.type.startsWith('image/')) {
      notify('Please choose an image file')
      return false
    }
    if (file.size > MAX_IMAGE_BYTES) {
      notify('Image is too large (max 5 MB)')
      return false
    }
    return true
  }

  async function uploadImage(productId: string, file: File) {
    const body = new FormData()
    body.append('image', file)
    const payload = (await apiFetch(`/admin/products/${productId}/image`, { method: 'POST', body })) as { imageUrl: string }
    return payload.imageUrl
  }

  async function changeMedicineImage(file: File | null) {
    if (!medicine || !file) return
    if (!validImage(file)) return
    try {
      await uploadImage(medicine.id, file)
      await reload()
      notify('Product image updated')
      setImageEditOpen(false)
    } catch (error: unknown) {
      notify(error instanceof Error ? error.message : 'Image upload failed')
    }
  }

  function openNew() {
    setEditingId(null)
    setOriginalExpiry('')
    setPendingImage(null)
    setForm({
      ...emptyForm(),
      storeId: activeStoreId || (storeFilter !== 'all' ? storeFilter : pharmacies[0]?.id ?? ''),
    })
    setOpen(true)
  }

  function openEdit(targetId?: string) {
    const target = targetId
      ? medicines.find((item) => item.id === targetId) ?? allMedicines.find((item) => item.id === targetId)
      : medicine
    if (!target) return
    const iso = expiryToIso(target.expiry)
    setSelectedId(target.id)
    setEditingId(target.id)
    setOriginalExpiry(iso)
    setPendingImage(null)
    setForm({
      storeId: target.storeId ?? pharmacies[0]?.id ?? '',
      name: target.name,
      brand: target.brand,
      companyId: target.companyId || '',
      genericName: target.genericName ?? '',
      strength: target.strength ?? '',
      category: categories.includes(target.category) ? target.category : '__custom__',
      categoryId: target.categoryId || '',
      customCategory: categories.includes(target.category) ? '' : target.category,
      barcode: target.barcode || '',
      price: String(target.price),
      unitLabel: target.unitLabel,
      stock: String(target.stock),
      sku: target.sku,
      description: target.description,
      batch: target.batch,
      expiry: iso,
      rxRequired: target.rxRequired,
      onlineSale: target.onlineSale,
      imageUrl: target.imageUrl ?? '',
    })
    setOpen(true)
  }

  function closeForm() {
    setOpen(false)
    setPendingImage(null)
  }

  async function saveMedicine() {
    if (saving) return

    const name = form.name.trim()
    if (!name) {
      notify('Enter a medicine name')
      return
    }
    if (name.length < 2 || !/[A-Za-z]{2}/.test(name) || !/^[A-Za-z0-9][A-Za-z0-9 .,'()/&+-]*$/.test(name)) {
      notify('Enter a valid medicine name (letters, at least 2 characters, no symbols like @ # $)')
      return
    }
    const sku = form.sku.trim()
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,39}$/.test(sku)) {
      notify('Enter a SKU (2-40 characters: letters, numbers, - or _)')
      return
    }
    if (!form.batch.trim()) {
      notify('Enter the batch number')
      return
    }
    if (!form.expiry.trim()) {
      notify('Choose the expiry date')
      return
    }
    if (!form.strength.trim() || !/\d/.test(form.strength)) {
      notify('Enter the strength with a number, e.g. 500mg')
      return
    }
    if (!form.unitLabel.trim()) {
      notify('Enter the pack, e.g. 30 tablets')
      return
    }
    if (form.category === '__custom__' && !form.customCategory.trim()) {
      notify('Enter a custom category')
      return
    }
    const price = Number(form.price)
    if (form.price.trim() === '' || !Number.isFinite(price) || price <= 0) {
      notify('Enter a valid price greater than 0')
      return
    }
    const stock = Number(form.stock)
    if (form.stock.trim() === '' || !Number.isInteger(stock) || stock < 0) {
      notify('Stock must be a whole number (0 or more)')
      return
    }
    const expiry = form.expiry.trim()
    if (expiry && expiry < todayIso() && (!editing || expiry !== originalExpiry)) {
      notify('Expiry date is in the past')
      return
    }
    if (pendingImage && !validImage(pendingImage)) return

    const storeId = form.storeId || pharmacies[0]?.id || ''
    const batch = form.batch.trim()
    const duplicate = allMedicines.some(
      (item) =>
        item.id !== editingId &&
        item.storeId === storeId &&
        item.name.trim().toLowerCase() === name.toLowerCase() &&
        (item.batch ?? '').trim().toLowerCase() === batch.toLowerCase(),
    )
    if (duplicate) {
      notify('This medicine with the same batch already exists in this store')
      return
    }
    const skuTaken = allMedicines.some(
      (item) => item.id !== editingId && item.storeId === storeId && (item.sku ?? '').trim().toLowerCase() === sku.toLowerCase(),
    )
    if (skuTaken) {
      notify('This SKU is already used by another medicine in this store')
      return
    }

    const categoryName = form.category === '__custom__' ? form.customCategory.trim() : form.category
    const matchedCategory = categoryItems.find((item) => item.name === categoryName)
    const matchedCompany =
      companies.find((item) => item.id === form.companyId) ||
      companies.find((item) => item.name.toLowerCase() === form.brand.trim().toLowerCase())
    const payload = {
      storeId,
      name,
      brand: matchedCompany?.name || form.brand.trim() || 'hera.',
      companyId: matchedCompany?.id || undefined,
      companyName: matchedCompany?.name || form.brand.trim() || undefined,
      categoryId: matchedCategory?.id || form.categoryId || undefined,
      genericName: form.genericName.trim() || undefined,
      strength: form.strength.trim() || undefined,
      category: categoryName,
      barcode: form.barcode.trim() || undefined,
      price,
      unitLabel: form.unitLabel.trim() || '1 unit',
      stock,
      sku,
      description: form.description.trim() || undefined,
      batch: batch || undefined,
      expiry: expiry || undefined,
      rxRequired: form.rxRequired,
      onlineSale: form.onlineSale,
      imageUrl: form.imageUrl.trim() || undefined,
    }

    setSaving(true)
    try {
      if (editingId) {
        const ok = await updateMedicine(editingId, payload)
        if (!ok) return
        if (pendingImage) {
          try {
            await uploadImage(editingId, pendingImage)
            await reload()
            notify('Image uploaded')
          } catch (error: unknown) {
            notify(error instanceof Error ? error.message : 'Image upload failed')
          }
        }
        closeForm()
        return
      }
      const id = await createMedicine(payload)
      if (!id) return
      if (pendingImage) {
        try {
          await uploadImage(id, pendingImage)
          await reload()
          notify('Image uploaded')
        } catch (error: unknown) {
          notify(error instanceof Error ? error.message : 'Image upload failed')
        }
      }
      setSearch('')
      setStockFilter('all')
      setStoreFilter(payload.storeId || 'all')
      setSelectedId(id)
      closeForm()
    } finally {
      setSaving(false)
    }
  }

  async function submitRestock() {
    if (!medicine || restocking) return
    const quantity = Number(restockQty)
    if (restockQty.trim() === '' || !Number.isInteger(quantity) || quantity <= 0) {
      notify('Enter a whole number greater than 0')
      return
    }
    setRestocking(true)
    try {
      const ok = await restock(medicine.id, quantity)
      if (ok) setRestockOpen(false)
    } finally {
      setRestocking(false)
    }
  }

  const selectedExpiry = medicine ? expiryInfo(medicine.expiry) : null

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{activeStore ? 'Products' : 'Medicines'}</h1>
          <p className="sub">
            {activeStore
              ? `${activeStore.code ? `${activeStore.code} · ` : ''}Stock, expiry, and catalog for ${activeStore.name} — changes sync to the app.`
              : 'Add, edit, stock, and publish products that sync to the mobile app.'}
          </p>
        </div>
        <div className="btn-row">
          {activeStoreId ? (
            <span className="count-pill">{activeStore?.name}</span>
          ) : (
            <select className="select" value={storeFilter} onChange={(event) => setStoreFilter(event.target.value)} aria-label="Store">
              <option value="all">All stores</option>
              {pharmacies.map((pharmacy) => (
                <option key={pharmacy.id} value={pharmacy.id}>{pharmacy.name}</option>
              ))}
            </select>
          )}
          <button className="btn-soft" type="button" onClick={() => setImportOpen(true)}>Import</button>
          <button
            className="btn-soft"
            type="button"
            onClick={() => {
              const params = new URLSearchParams()
              const effectiveStoreId = activeStoreId || (storeFilter !== 'all' ? storeFilter : '')
              if (effectiveStoreId) params.set('storeId', effectiveStoreId)
              if (search.trim()) params.set('q', search.trim())
              const catId = categoryFilter !== 'all' ? categoryItems.find((c) => c.name === categoryFilter)?.id : ''
              if (catId) params.set('categoryId', catId)
              const qs = params.toString()
              void apiFetch(`/admin/products/export${qs ? `?${qs}` : ''}`)
                .then((blob) => {
                  if (!(blob instanceof Blob)) return
                  const url = URL.createObjectURL(blob)
                  const link = document.createElement('a')
                  link.href = url
                  link.download = 'hera-medicines-export.xlsx'
                  link.click()
                  URL.revokeObjectURL(url)
                })
                .catch((error) => {
                  notify(error instanceof Error ? error.message : 'Export failed')
                })
            }}
          >
            Export Excel
          </button>
          {medicine ? <button className="btn-soft" type="button" onClick={() => openEdit(medicine.id)}><Pencil size={15} /> Edit / Update</button> : null}
          {medicine ? <button className="btn-soft" type="button" onClick={() => setImageEditOpen(true)}><ImagePlus size={15} /> Edit pic</button> : null}
          {medicine ? <button className="btn-soft" type="button" onClick={() => setRestockOpen(true)}><PackagePlus size={15} /> Restock</button> : null}
          {medicine ? <button className="btn-soft" type="button" onClick={() => { void deactivateMedicine(medicine.id).then(() => setRefreshTick((t) => t + 1)) }}><Pause size={15} /> Deactivate</button> : null}
          {medicine ? <button className="btn-soft" type="button" onClick={() => setConfirmDelete(true)}><Trash2 size={15} /> Delete</button> : null}
          <button className="btn-dark" type="button" onClick={openNew}><Plus size={16} /> New medicine</button>
        </div>
      </div>

      <div className="page-toolbar">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name, SKU, barcode, brand, batch…"
          aria-label="Search medicines"
        />
        <select className="select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Filter category">
          <option value="all">All categories</option>
          {categories.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <select className="select" value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)} aria-label="Filter company">
          <option value="all">All companies</option>
          {[...new Set([...(companies.map((c) => c.name)), ...allMedicines.map((m) => m.companyName || m.brand)].filter(Boolean))].sort().map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <select
          className="select"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          aria-label="Sort medicines"
        >
          <option value="name_asc">Name (A–Z)</option>
          <option value="name_desc">Name (Z–A)</option>
          <option value="stock_asc">Stock (Low–High)</option>
          <option value="stock_desc">Stock (High–Low)</option>
          <option value="price_asc">Price (Low–High)</option>
          <option value="price_desc">Price (High–Low)</option>
        </select>
        <div className="inline-actions">
          {(['all', 'in_stock', 'low', 'out', 'expiring', 'expired'] as const).map((filter) => (
            <button key={filter} className={stockFilter === filter ? 'chip is-on' : 'chip'} type="button" onClick={() => setStockFilter(filter)}>
              {{ all: 'All stock', in_stock: 'In stock', low: 'Low stock', out: 'Out of stock', expiring: 'Expiring soon', expired: 'Expired' }[filter]}
            </button>
          ))}
        </div>
        <span className="count-pill">
          {medicines.length} on page · {totalCount} total
          {low.length ? ` · ${low.length} low` : ''}
          {expiredCount ? ` · ${expiredCount} expired` : ''}
          {expiringCount ? ` · ${expiringCount} expiring` : ''}
        </span>
        <span className="count-pill">Store: {scopeName} · as of {new Date().toLocaleDateString()}</span>
      </div>

      <section className="card" style={{ marginBottom: 16 }}>
        <div className="block-head">
          <h2>Categories, companies & barcode lookup</h2>
        </div>
        <div className="btn-row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <input className="select" style={{ minWidth: 160 }} value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} placeholder="New category" />
          <button
            className="btn-soft"
            type="button"
            onClick={() => {
              const name = newCategoryName.trim()
              if (!name) return notify('Enter a category name')
              void apiFetch('/admin/categories', { method: 'POST', body: JSON.stringify({ name }) })
                .then(async () => {
                  setNewCategoryName('')
                  const payload = (await apiFetch('/admin/categories')) as { categories: string[]; items?: { id: string; name: string }[] }
                  setCategories(payload.categories)
                  setCategoryItems(payload.items ?? [])
                  notify(`Category “${name}” saved`)
                })
                .catch((error: unknown) => notify(error instanceof Error ? error.message : 'Could not save category'))
            }}
          >
            Add category
          </button>
          <input className="select" style={{ minWidth: 160 }} value={newCompanyName} onChange={(e) => setNewCompanyName(e.target.value)} placeholder="New company" />
          <button
            className="btn-soft"
            type="button"
            onClick={() => {
              const name = newCompanyName.trim()
              if (!name) return notify('Enter a company name')
              void apiFetch('/admin/companies', { method: 'POST', body: JSON.stringify({ name }) })
                .then(async () => {
                  setNewCompanyName('')
                  const payload = (await apiFetch('/admin/companies')) as { items?: { id: string; name: string }[] }
                  setCompanies(payload.items ?? [])
                  notify(`Company “${name}” saved`)
                })
                .catch((error: unknown) => notify(error instanceof Error ? error.message : 'Could not save company'))
            }}
          >
            Add company
          </button>
          <input
            className="select"
            style={{ minWidth: 200 }}
            value={lookupCode}
            onChange={(e) => setLookupCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void (async () => {
                  const code = lookupCode.trim()
                  if (!code) return notify('Scan or enter a barcode / SKU')
                  setLookupBusy(true)
                  try {
                    const params = new URLSearchParams({ code })
                    if (storeFilter !== 'all') params.set('storeId', storeFilter)
                    else if (activeStoreId) params.set('storeId', activeStoreId)
                    const payload = (await apiFetch(`/catalog/lookup?${params}`)) as { product: { id: string; name: string; storeId?: string } }
                    setSearch(payload.product.name)
                    setSelectedId(payload.product.id)
                    if (payload.product.storeId) setStoreFilter(payload.product.storeId)
                    notify(`Found ${payload.product.name}`)
                  } catch (error: unknown) {
                    notify(error instanceof Error ? error.message : 'No medicine matched this code')
                  } finally {
                    setLookupBusy(false)
                  }
                })()
              }
            }}
            placeholder="Scan barcode / QR / SKU then Enter"
            aria-label="Barcode lookup"
          />
          <button
            className="btn-dark"
            type="button"
            disabled={lookupBusy}
            onClick={() => {
              const code = lookupCode.trim()
              if (!code) return notify('Scan or enter a barcode / SKU')
              setLookupBusy(true)
              const params = new URLSearchParams({ code })
              if (storeFilter !== 'all') params.set('storeId', storeFilter)
              else if (activeStoreId) params.set('storeId', activeStoreId)
              void apiFetch(`/catalog/lookup?${params}`)
                .then((payload) => {
                  const product = (payload as { product: { id: string; name: string; storeId?: string } }).product
                  setSearch(product.name)
                  setSelectedId(product.id)
                  if (product.storeId) setStoreFilter(product.storeId)
                  notify(`Found ${product.name}`)
                })
                .catch((error: unknown) => notify(error instanceof Error ? error.message : 'No medicine matched this code'))
                .finally(() => setLookupBusy(false))
            }}
          >
            {lookupBusy ? 'Looking up…' : 'Lookup code'}
          </button>
        </div>
      </section>

      {alertTiles.some((tile) => tile.list.length > 0) ? (
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="block-head">
            <h2>Stock alerts</h2>
          </div>
          <div className="metric-grid" style={{ marginBottom: 0 }}>
            {alertTiles.map((tile) => (
              <button
                key={tile.key}
                type="button"
                className="metric-tile"
                style={{ textAlign: 'left', cursor: 'pointer', opacity: tile.list.length ? 1 : 0.55, border: '1px solid var(--line)' }}
                onClick={() => setStockFilter(tile.key)}
              >
                <strong className="metric-value" style={{ color: tile.list.length ? 'var(--bad)' : undefined }}>{tile.list.length}</strong>
                <div>{tile.label}</div>
                <small>{tile.list.slice(0, 3).map((item) => item.name).join(', ')}{tile.list.length > 3 ? '…' : ''}</small>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="card" style={{ marginBottom: 16 }}>
        <div className="block-head">
          <h2>All products</h2>
          <div className="btn-row" style={{ alignItems: 'center' }}>
            <select
              className="select"
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value) as 25 | 50 | 100)}
              aria-label="Records per page"
            >
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
            </select>
            <span className="count-pill">
              Page {page} of {totalPages} · {totalCount} total
            </span>
          </div>
        </div>
        {pageError ? (
          <div className="error-banner" role="alert" style={{ marginBottom: 12 }}>
            {pageError}
          </div>
        ) : null}
        {pageLoading && medicines.length === 0 ? (
          <div className="empty">Loading medicines…</div>
        ) : medicines.length === 0 ? (
          <div className="empty">
            {pageError ? 'This page could not be loaded.' : 'No medicines match. Add one or clear the search.'}
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Pic</th>
                  <th>Name</th>
                  <th>SKU / Barcode</th>
                  <th>Store</th>
                  <th>Category</th>
                  <th>Company</th>
                  <th>Price</th>
                  <th>Stock</th>
                  <th>Expiry</th>
                  <th>Status</th>
                  <th>Options</th>
                </tr>
              </thead>
              <tbody>
                {medicines.map((item) => {
                  const outOfStock = item.stock <= 0
                  const exp = expiryInfo(item.expiry)
                  return (
                  <tr
                    key={item.id}
                    className={item.id === medicine?.id ? 'is-selected' : ''}
                    onClick={() => selectMedicine(item.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td>
                      {item.imageUrl ? (
                        <img
                          className="product-thumb"
                          src={productImageSrc(item.imageUrl)}
                          alt=""
                          onError={onProductImgError}
                        />
                      ) : (
                        <img className="product-thumb" src={PRODUCT_IMG_FALLBACK} alt="" />
                      )}
                    </td>
                    <td><strong>{item.name}</strong><div className="sub">{item.brand} · {item.unitLabel}</div></td>
                    <td>
                      {item.sku || '—'}
                      <div className="sub">{item.barcode || 'No barcode'}</div>
                    </td>
                    <td>{item.storeName ?? '—'}</td>
                    <td>{item.category}</td>
                    <td>{item.companyName || item.brand || '—'}</td>
                    <td>{money(item.price)}</td>
                    <td>{item.stock}</td>
                    <td>
                      {exp.state === 'ok' ? (
                        formatExpiry(item.expiry)
                      ) : (
                        <span style={{ color: '#d92d20', fontWeight: 600 }}>
                          {exp.label}
                          <div className="sub" style={{ color: '#d92d20' }}>{formatExpiry(item.expiry)}</div>
                        </span>
                      )}
                    </td>
                    <td>
                      {outOfStock && item.onlineSale && !item.held ? (
                        <span className="tag off">Out of stock</span>
                      ) : (
                        <span className={item.held || !item.onlineSale ? 'tag off' : 'tag on'}>
                          {item.held ? 'Held' : item.onlineSale ? 'In app' : 'Offline'}
                        </span>
                      )}
                    </td>
                    <td>
                      <div className="btn-row" onClick={(event) => event.stopPropagation()}>
                        <button className="btn-soft" type="button" onClick={() => openEdit(item.id)}><Pencil size={14} /> Edit</button>
                        <button className="btn-soft" type="button" onClick={() => { selectMedicine(item.id); setRestockOpen(true) }}><PackagePlus size={14} /> Restock</button>
                        <button className="btn-soft" type="button" onClick={() => void deactivateMedicine(item.id).then(() => setRefreshTick((t) => t + 1))}><Pause size={14} /> Deactivate</button>
                      </div>
                    </td>
                  </tr>
                )})}
              </tbody>
            </table>
          </div>
        )}
        <div className="btn-row" style={{ justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
          <span className="sub">
            Showing page {page} of {totalPages} ({totalCount} total medicines)
          </span>
          <div className="btn-row">
            <button
              className="btn-soft"
              type="button"
              disabled={page <= 1 || pageLoading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <button
              className="btn-soft"
              type="button"
              disabled={page >= totalPages || pageLoading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {medicine ? <section className="manage-grid">
        <article className="card">
          <div className="block-head">
            <h2>Selected medicine</h2>
            <span className="count-pill">{index + 1} / {medicines.length}</span>
          </div>
          <div className="med-stage">
            <div className="selected-photo">
              {medicine.imageUrl ? (
                <img
                  src={productImageSrc(medicine.imageUrl)}
                  alt={medicine.name}
                  onError={onProductImgError}
                />
              ) : (
                <div className="selected-photo-empty">No product picture yet</div>
              )}
              <button className="btn-soft photo-edit-btn" type="button" onClick={() => setImageEditOpen(true)}>
                <ImagePlus size={14} /> {medicine.imageUrl ? 'Edit pic' : 'Add pic'}
              </button>
            </div>
            <div className="flip-scene">
              <div className={flipped ? 'flipper is-flipped' : 'flipper'}>
                <div className="face">
                  <div className="face-top">
                    <span className="pill-lite">{medicine.held ? 'On hold' : medicine.onlineSale ? 'Active' : 'Hidden'}</span>
                    <b>hera.</b>
                  </div>
                  <div className="brand-name">{medicine.storeName ? `${medicine.storeName} · ` : ''}{medicine.brand} · {medicine.category}</div>
                  <h3>{medicine.name}</h3>
                  <div className="sku-row">
                    <div>
                      <small>EXP</small>
                      <b style={selectedExpiry && selectedExpiry.state !== 'ok' ? { color: '#d92d20' } : undefined}>
                        {formatExpiry(medicine.expiry)}
                      </b>
                    </div>
                    <div><small>STOCK</small><b>{medicine.stock}</b></div>
                  </div>
                </div>
                <div className="face back">
                  <div className="face-top"><span className="pill-lite">{medicine.unitLabel}</span><b>{money(medicine.price)}</b></div>
                  <h3>Batch {medicine.batch || '—'}</h3>
                  <p>SKU: {medicine.sku || '—'}</p>
                  <p>Barcode: {medicine.barcode || '—'}</p>
                  <p>Company: {medicine.companyName || medicine.brand || '—'}</p>
                  <p>Category: {medicine.category}</p>
                  <p>{medicine.description}</p>
                </div>
              </div>
            </div>
            <p className="hint">Select any row above, then flip the card for batch detail</p>
            <div className="switcher">
              {medicines.map((item) => (
                <button key={item.id} className={item.id === medicine.id ? 'is-on' : ''} type="button" onClick={() => selectMedicine(item.id)} title={item.name}>
                  {item.name.slice(0, 3).toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="action-grid">
            <button type="button" onClick={() => void updateMedicine(medicine.id, { held: !medicine.held })}>
              <Pause size={16} /> {medicine.held ? 'Release' : 'Hold'}
            </button>
            <button type="button" onClick={() => setFlipped(true)}><Eye size={16} /> Show detail</button>
            <button type="button" onClick={() => setFlipped((value) => !value)}><RotateCw size={16} /> Flip card</button>
          </div>
        </article>
        <article className="card">
          <div className="block-head">
            <h2>Listing controls</h2>
            <span className={medicine.held || !medicine.onlineSale ? 'tag off' : 'tag on'}>
              {medicine.held ? 'Held' : medicine.onlineSale ? 'In app' : 'Offline'}
            </span>
          </div>
          <div className="control-row">
            <span className="control-ico"><ShoppingBag size={16} /></span>
            <div>
              <strong>Online sales</strong>
              <p>Show this medicine in the mobile app catalog.</p>
            </div>
            <Toggle on={medicine.onlineSale} label="Online sales" onClick={() => void updateMedicine(medicine.id, { onlineSale: !medicine.onlineSale })} />
          </div>
          <div className="control-row">
            <span className="control-ico"><Shield size={16} /></span>
            <div>
              <strong>Prescription required</strong>
              <p>Patients must upload a prescription before checkout.</p>
            </div>
            <Toggle on={medicine.rxRequired} label="Prescription required" onClick={() => void updateMedicine(medicine.id, { rxRequired: !medicine.rxRequired })} />
          </div>
          <div className="control-row">
            <span className="control-ico"><Bell size={16} /></span>
            <div>
              <strong>Low-stock alerts</strong>
              <p>Notify the team when stock falls under {threshold} units.</p>
            </div>
            <Toggle on={medicine.lowStockAlerts} label="Low-stock alerts" onClick={() => void updateMedicine(medicine.id, { lowStockAlerts: !medicine.lowStockAlerts })} />
          </div>
          <div className="profile-stat"><span>Price</span><b>{money(medicine.price)}</b></div>
          <div className="profile-stat"><span>Stock</span><b>{medicine.stock}</b></div>
          <div className="profile-stat"><span>Store</span><b>{medicine.storeName ?? '—'}</b></div>
        </article>
      </section> : null}

      {medicine ? (
        <article className="card" style={{ marginBottom: 16 }}>
          <div className="block-head">
            <h2>Same formula / Alternatives</h2>
            <span className="count-pill">{formulaAlts.length}</span>
          </div>
          <p className="sub">
            {formulaName ? (
              <>
                Active ingredient: <strong>{formulaName}</strong>.{' '}
              </>
            ) : null}
            {formulaSafety ||
              'Matches use recorded generic name. Confirm substitutions with a pharmacist — formula match is not a clinical interchangeability claim.'}
          </p>
          {formulaLoading ? <p className="sub">Loading alternatives…</p> : null}
          {formulaError ? <p className="sub" style={{ color: '#d92d20' }}>{formulaError}</p> : null}
          {!formulaLoading && !formulaError && formulaAlts.length === 0 ? (
            <p className="sub">{formulaMessage || 'No same-formula alternatives at this pharmacy.'}</p>
          ) : null}
          {formulaAlts.map((item) => (
            <div className="fee-row" key={item.id}>
              <div>
                <strong>{item.name}</strong>
                <p className="sub">
                  {[item.brand, item.strength, item.unitLabel, item.matchLabel].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="btn-row">
                <span className="count-pill">{money(item.price)}</span>
                <span className="count-pill">{item.inStock ? `Stock ${item.stock ?? '—'}` : 'Out of stock'}</span>
                <button className="btn-soft" type="button" onClick={() => selectMedicine(item.id)}>
                  Open
                </button>
              </div>
            </div>
          ))}
        </article>
      ) : null}

      {medicine ? <StockHistory key={medicine.id} productId={medicine.id} stock={medicine.stock} onChanged={() => void reload()} /> : null}

      <Modal open={open} title={editing ? 'Edit medicine' : 'New medicine'} subtitle="Prices and stock save to the shared catalog and appear in the app when online sales are on." onClose={closeForm}>
        <label className="field">Pharmacy
          <select
            value={form.storeId}
            disabled={Boolean(activeStoreId)}
            onChange={(event) => setForm({ ...form, storeId: event.target.value })}
          >
            {pharmacies.map((pharmacy) => (
              <option key={pharmacy.id} value={pharmacy.id}>{pharmacy.name}</option>
            ))}
          </select>
        </label>
        <label className="field">Name
          <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
        </label>
        <label className="field">SKU (required)
          <input value={form.sku} onChange={(event) => setForm({ ...form, sku: event.target.value })} placeholder="e.g. OK-001" />
        </label>
        <label className="field">Barcode / QR
          <input value={form.barcode} onChange={(event) => setForm({ ...form, barcode: event.target.value })} placeholder="Scan or type barcode" />
        </label>
        <label className="field">Company / manufacturer
          <select
            value={form.companyId || form.brand}
            onChange={(event) => {
              const value = event.target.value
              const company = companies.find((item) => item.id === value || item.name === value)
              setForm({
                ...form,
                companyId: company?.id || '',
                brand: company?.name || value,
              })
            }}
          >
            <option value="hera.">hera.</option>
            {companies.map((company) => (
              <option key={company.id} value={company.id}>{company.name}</option>
            ))}
          </select>
        </label>
        <label className="field">Brand (override)
          <input value={form.brand} onChange={(event) => setForm({ ...form, brand: event.target.value, companyId: '' })} />
        </label>
        <label className="field">Generic name
          <input value={form.genericName} onChange={(event) => setForm({ ...form, genericName: event.target.value })} placeholder="e.g. Paracetamol" />
        </label>
        <label className="field">Strength (required)
          <input value={form.strength} onChange={(event) => setForm({ ...form, strength: event.target.value })} placeholder="e.g. 500mg" />
        </label>
        <label className="field">Category
          <select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value, categoryId: categoryItems.find((c) => c.name === event.target.value)?.id || '' })}>
            {categories.map((category) => (
              <option key={category} value={category}>{category}</option>
            ))}
            <option value="__custom__">Custom…</option>
          </select>
        </label>
        {form.category === '__custom__' ? (
          <label className="field">Custom category
            <input value={form.customCategory} onChange={(event) => setForm({ ...form, customCategory: event.target.value })} />
          </label>
        ) : null}
        <label className="field">Pack (required)
          <input value={form.unitLabel} onChange={(event) => setForm({ ...form, unitLabel: event.target.value })} />
        </label>
        <label className="field">Price (required)
          <input inputMode="decimal" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} placeholder="e.g. 12.50" />
        </label>
        <label className="field">Stock (required)
          <input inputMode="numeric" value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} placeholder="e.g. 20" />
        </label>
        <label className="field">Batch (required)
          <input value={form.batch} onChange={(event) => setForm({ ...form, batch: event.target.value })} placeholder="e.g. CC-26-041" />
        </label>
        <label className="field">Expiry (required)
          <input
            type="date"
            min={editing ? undefined : todayIso()}
            value={form.expiry}
            onChange={(event) => setForm({ ...form, expiry: event.target.value })}
          />
        </label>
        <label className="field">Description
          <textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} rows={3} />
        </label>
        <label className="field">Image URL
          <input value={form.imageUrl} onChange={(event) => setForm({ ...form, imageUrl: event.target.value })} placeholder="/uploads/products/… or https://…" />
        </label>
        <label className="field">Upload image
          <input
            type="file"
            accept="image/*"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null
              if (file && !validImage(file)) {
                event.target.value = ''
                setPendingImage(null)
                return
              }
              setPendingImage(file)
            }}
          />
        </label>
        <label className="check">
          <input type="checkbox" checked={form.onlineSale} onChange={(event) => setForm({ ...form, onlineSale: event.target.checked })} />
          Available in the app
        </label>
        <label className="check">
          <input type="checkbox" checked={form.rxRequired} onChange={(event) => setForm({ ...form, rxRequired: event.target.checked })} />
          Requires a prescription
        </label>
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={closeForm}>Cancel</button>
          <button className="btn-dark" type="button" disabled={saving} onClick={() => { void saveMedicine() }}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add medicine'}
          </button>
        </div>
      </Modal>

      <Modal open={restockOpen} title="Restock medicine" subtitle="Units are added to stock and sync to the app immediately." onClose={() => setRestockOpen(false)}>
        <label className="field">Quantity to add
          <input inputMode="numeric" value={restockQty} onChange={(event) => setRestockQty(event.target.value)} />
        </label>
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={() => setRestockOpen(false)}>Cancel</button>
          <button className="btn-dark" type="button" disabled={restocking} onClick={() => { void submitRestock() }}>
            {restocking ? 'Adding…' : 'Add stock'}
          </button>
        </div>
      </Modal>

      <Modal open={confirmDelete} title="Delete this medicine" subtitle="Past orders keep the name and price that were charged. The product is removed from the catalog and cannot be ordered again." onClose={() => setConfirmDelete(false)}>
        <p className="sub">Prefer Deactivate if you only want to hide it from the app while keeping the record.</p>
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={() => setConfirmDelete(false)}>Cancel</button>
          <button className="btn-dark" type="button" onClick={() => { if (!medicine) return; void deleteMedicine(medicine.id).then((ok) => { if (ok) setConfirmDelete(false) }) }}>Delete</button>
        </div>
      </Modal>

      <Modal open={imageEditOpen} title="Edit product picture" subtitle="This picture shows in admin and in the mobile app catalog." onClose={() => setImageEditOpen(false)}>
        {medicine?.imageUrl ? (
          <img
            className="product-preview"
            src={productImageSrc(medicine.imageUrl)}
            alt={medicine.name}
            onError={onProductImgError}
          />
        ) : (
          <div className="selected-photo-empty">No picture yet</div>
        )}
        <label className="field">Choose a new image
          <input
            type="file"
            accept="image/*"
            onChange={(event) => {
              const input = event.target
              const file = input.files?.[0] ?? null
              void changeMedicineImage(file).finally(() => {
                input.value = ''
              })
            }}
          />
        </label>
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={() => setImageEditOpen(false)}>Close</button>
        </div>
      </Modal>
      <ProductImport open={importOpen} onClose={() => setImportOpen(false)} onImported={() => setRefreshTick((t) => t + 1)} />
    </>
  )
}