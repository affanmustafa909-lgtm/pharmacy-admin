import { useCallback, useEffect, useState } from 'react'
import { Star } from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import { API_BASE, apiFetch, fetchPrivateObjectUrl } from '../services/http'
import type { AdminProductReview } from '../types'

function mediaUrl(path?: string) {
  if (!path) return ''
  if (path.startsWith('http://') || path.startsWith('https://')) return path
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`
}

interface AdminStoreReview {
  id: string
  rating: number
  comment: string
  createdAt: string
  updatedAt: string
  orderNumber: string
  orderStatus: string
  storeId: string
  storeCode: string
  storeName: string
  customerId: string
  customerName: string
  customerEmail: string
  status: 'published'
}

export function ReviewsPage() {
  const { activeStoreId, notify } = useDashboard()
  const [tab, setTab] = useState<'product' | 'store'>('product')
  const [items, setItems] = useState<AdminProductReview[]>([])
  const [storeItems, setStoreItems] = useState<AdminStoreReview[]>([])
  const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0 })
  const [total, setTotal] = useState(0)
  const [storeTotal, setStoreTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<string>('pending')
  const [rating, setRating] = useState('')
  const [q, setQ] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedStoreReviewId, setSelectedStoreReviewId] = useState<string | null>(null)
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({})

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' })
      if (rating) params.set('rating', rating)
      if (q.trim()) params.set('q', q.trim())
      if (activeStoreId) params.set('storeId', activeStoreId)
      if (tab === 'store') {
        const payload = (await apiFetch(`/admin/reviews/stores?${params}`)) as {
          total: number
          items: AdminStoreReview[]
        }
        setStoreItems(payload.items)
        setStoreTotal(payload.total)
        setSelectedStoreReviewId((prev) =>
          prev && payload.items.some((i) => i.id === prev) ? prev : payload.items[0]?.id ?? null,
        )
      } else {
        if (status) params.set('status', status)
        const payload = (await apiFetch(`/admin/reviews?${params}`)) as {
          total: number
          counts: { pending: number; approved: number; rejected: number }
          items: AdminProductReview[]
        }
        setItems(payload.items)
        setTotal(payload.total)
        setCounts(payload.counts)
        setSelectedId((prev) =>
          prev && payload.items.some((i) => i.id === prev) ? prev : payload.items[0]?.id ?? null,
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load reviews')
    } finally {
      setLoading(false)
    }
  }, [activeStoreId, page, q, rating, status, tab])

  useEffect(() => {
    void load()
  }, [load])

  const selected = items.find((item) => item.id === selectedId) || null
  const selectedStoreReview = storeItems.find((item) => item.id === selectedStoreReviewId) || null

  useEffect(() => {
    let active = true
    const createdUrls: string[] = []
    setPhotoUrls({})
    if (!selected?.photos?.length) return () => undefined
    void Promise.all(
      selected.photos.map(async (p) => {
        try {
          const { url } = await fetchPrivateObjectUrl(p)
          createdUrls.push(url)
          return [p, url] as const
        } catch {
          return [p, ''] as const
        }
      }),
    ).then((entries) => {
      if (!active) {
        createdUrls.forEach((u) => URL.revokeObjectURL(u))
        return
      }
      const next: Record<string, string> = {}
      for (const [k, v] of entries) {
        if (v) next[k] = v
      }
      setPhotoUrls(next)
    })
    return () => {
      active = false
      createdUrls.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [selected?.id, selected?.photos])

  async function decide(action: 'approve' | 'reject') {
    if (!selected || busy) return
    if (action === 'reject' && !notes.trim()) {
      notify('Enter a rejection reason before rejecting a review')
      return
    }
    setBusy(true)
    try {
      await apiFetch(`/admin/reviews/${encodeURIComponent(selected.id)}/decision`, {
        method: 'POST',
        body: JSON.stringify({ action, notes: notes.trim() || undefined }),
      })
      notify(`Review ${action === 'approve' ? 'approved' : 'rejected'}`)
      setNotes('')
      await load()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Moderation failed')
    } finally {
      setBusy(false)
    }
  }

  async function removeStoreReview() {
    if (!selectedStoreReview || busy) return
    if (!window.confirm(`Remove store review for ${selectedStoreReview.orderNumber} (${selectedStoreReview.storeName})?`)) {
      return
    }
    setBusy(true)
    try {
      await apiFetch(`/admin/reviews/stores/${encodeURIComponent(selectedStoreReview.id)}`, {
        method: 'DELETE',
      })
      notify('Store review removed and store rating updated')
      await load()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not remove store review')
    } finally {
      setBusy(false)
    }
  }

  const allCount = counts.pending + counts.approved + counts.rejected

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{tab === 'store' ? 'Store Reviews' : 'Product Reviews'}</h1>
          <p className="sub">
            {tab === 'store'
              ? 'Inspect and moderate customer pharmacy ratings submitted on completed orders.'
              : 'Moderate individual customer product reviews. Only approved reviews contribute to public product ratings.'}
          </p>
        </div>
        <button type="button" className="ghost-btn" onClick={() => void load()}>
          Refresh
        </button>
      </header>

      <div className="chip-row">
        <button
          type="button"
          className={tab === 'product' ? 'chip on' : 'chip'}
          onClick={() => {
            setTab('product')
            setPage(1)
          }}
        >
          Product Reviews
        </button>
        <button
          type="button"
          className={tab === 'store' ? 'chip on' : 'chip'}
          onClick={() => {
            setTab('store')
            setPage(1)
          }}
        >
          Store Reviews
        </button>
      </div>

      {tab === 'product' ? (
        <div className="chip-row">
          {[
            { id: '', label: `All (${allCount})` },
            { id: 'pending', label: `Pending (${counts.pending})` },
            { id: 'approved', label: `Approved (${counts.approved})` },
            { id: 'rejected', label: `Rejected (${counts.rejected})` },
          ].map((chip) => (
            <button
              key={chip.id || 'all'}
              type="button"
              className={status === chip.id ? 'chip on' : 'chip'}
              onClick={() => {
                setStatus(chip.id)
                setPage(1)
              }}
            >
              {chip.label}
            </button>
          ))}
        </div>
      ) : null}

      {error ? <p className="sub">{error}</p> : null}

      {tab === 'store' ? (
        <section className="split-panel">
          <div className="panel">
            <div className="toolbar">
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search pharmacy, customer, order #, or comment"
              />
              <select
                value={rating}
                onChange={(e) => {
                  setRating(e.target.value)
                  setPage(1)
                }}
              >
                <option value="">All ratings</option>
                {[5, 4, 3, 2, 1].map((r) => (
                  <option key={r} value={String(r)}>
                    {r} ★
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setPage(1)
                  void load()
                }}
              >
                Apply
              </button>
            </div>
            <p className="sub">{loading ? 'Loading…' : `${storeTotal} store review(s)`}</p>
            <div>
              {storeItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={selectedStoreReviewId === item.id ? 'list-row on' : 'list-row'}
                  onClick={() => setSelectedStoreReviewId(item.id)}
                >
                  <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                    <strong>{item.storeName}</strong>
                    <div className="sub">
                      {item.rating} ★ · published · {item.customerName}
                    </div>
                    <div className="sub">
                      Order: {item.orderNumber} · {new Date(item.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                </button>
              ))}
              {!loading && storeItems.length === 0 ? <p className="sub">No store reviews match this filter.</p> : null}
            </div>
          </div>
          <div className="panel">
            {selectedStoreReview ? (
              <div className="detail-stack">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <h2 style={{ margin: 0 }}>{selectedStoreReview.storeName}</h2>
                    <p className="sub">
                      Order {selectedStoreReview.orderNumber} ({selectedStoreReview.orderStatus}) · {selectedStoreReview.customerName}
                    </p>
                  </div>
                  <span className="pill ok">Published</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      size={16}
                      fill={star <= selectedStoreReview.rating ? '#f59e0b' : 'none'}
                      color={star <= selectedStoreReview.rating ? '#f59e0b' : '#cbd5e1'}
                    />
                  ))}
                  <span className="sub" style={{ marginLeft: 6 }}>{selectedStoreReview.rating} / 5</span>
                </div>
                <p>{selectedStoreReview.comment || 'No written comment.'}</p>
                <p className="sub">Submitted {new Date(selectedStoreReview.createdAt).toLocaleString()}</p>
                <div className="btn-row">
                  <button type="button" className="btn-ghost" disabled={busy} onClick={() => void removeStoreReview()}>
                    Remove review
                  </button>
                </div>
              </div>
            ) : (
              <p className="sub">Select a store review to inspect details.</p>
            )}
          </div>
        </section>
      ) : (
        <>

      <section className="split-panel">
        <div className="panel">
          <div className="toolbar">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search product, customer, order #, or comment"
            />
            <select
              value={rating}
              onChange={(e) => {
                setRating(e.target.value)
                setPage(1)
              }}
            >
              <option value="">All ratings</option>
              {[5, 4, 3, 2, 1].map((r) => (
                <option key={r} value={String(r)}>
                  {r} ★
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setPage(1)
                void load()
              }}
            >
              Apply
            </button>
          </div>

          <p className="sub">{loading ? 'Loading…' : `${total} review(s)`}</p>

          <div>
            {items.map((item) => {
              const thumb = mediaUrl(item.productImageUrl)
              return (
                <button
                  key={item.id}
                  type="button"
                  className={selectedId === item.id ? 'list-row on' : 'list-row'}
                  onClick={() => {
                    setSelectedId(item.id)
                    setNotes(item.moderationNotes || '')
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}>
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={item.productName}
                        style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                      />
                    ) : null}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.productName}
                      </strong>
                      <span className="sub">
                        {item.rating}★ · {item.status} · {item.customerName || item.customerEmail}
                      </span>
                    </div>
                  </div>
                </button>
              )
            })}
            {!items.length && !loading ? <p className="empty">No reviews match these filters.</p> : null}
          </div>

          {total > 20 ? (
            <div className="pager-row">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Previous
              </button>
              <span className="sub">
                Page {page} of {Math.max(1, Math.ceil(total / 20))}
              </span>
              <button
                type="button"
                disabled={page >= Math.ceil(total / 20)}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          ) : null}
        </div>

        <div className="panel">
          {selected ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12 }}>
                {selected.productImageUrl ? (
                  <img
                    src={mediaUrl(selected.productImageUrl)}
                    alt={selected.productName}
                    style={{ width: 64, height: 64, borderRadius: 10, objectFit: 'cover' }}
                  />
                ) : null}
                <div>
                  <h2 style={{ margin: 0 }}>{selected.productName}</h2>
                  <p className="sub">
                    Store: {selected.storeName} · Order: {selected.orderNumber} ({selected.orderStatus})
                  </p>
                  <p className="sub">
                    Customer: {selected.customerName} ({selected.customerEmail})
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    size={18}
                    fill={s <= selected.rating ? '#f59e0b' : 'none'}
                    color={s <= selected.rating ? '#f59e0b' : '#94a3b8'}
                  />
                ))}
                <span className="sub" style={{ marginLeft: 6 }}>
                  Status: <b>{selected.status}</b> · Submitted {new Date(selected.createdAt).toLocaleString()}
                </span>
              </div>

              {selected.moderatedAt ? (
                <p className="sub">
                  Moderated {new Date(selected.moderatedAt).toLocaleString()}
                  {selected.moderatedBy ? ` by ${selected.moderatedBy}` : ''}
                </p>
              ) : null}

              <div className="ocr-box" style={{ marginTop: 8 }}>
                {selected.comment}
              </div>

              {selected.photos.length > 0 ? (
                <div style={{ marginTop: 12 }}>
                  <p className="sub" style={{ marginBottom: 6 }}>
                    Customer uploaded photos ({selected.photos.length})
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {selected.photos.map((photoPath, idx) => {
                      const src = photoUrls[photoPath] || ''
                      if (!src) return null
                      return (
                        <a
                          key={`${selected.id}-photo-${idx}`}
                          href={src}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <img
                            src={src}
                            alt={`Customer review ${idx + 1}`}
                            style={{
                              width: 88,
                              height: 88,
                              borderRadius: 10,
                              objectFit: 'cover',
                              border: '1px solid var(--border, #d7e0e8)',
                            }}
                          />
                        </a>
                      )
                    })}
                  </div>
                </div>
              ) : null}

              <label style={{ marginTop: 12 }}>
                Moderation notes {selected.status !== 'rejected' ? '(required when rejecting)' : ''}
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  placeholder="Optional approval note or required rejection reason"
                />
              </label>

              <div className="action-row">
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => void decide('approve')}
                >
                  Approve review
                </button>
                <button
                  type="button"
                  className="danger"
                  disabled={busy}
                  onClick={() => void decide('reject')}
                >
                  Reject review
                </button>
              </div>
            </>
          ) : (
            <p className="empty">Select a review from the list to inspect and moderate.</p>
          )}
        </div>
      </section>
        </>
      )}
    </div>
  )
}
