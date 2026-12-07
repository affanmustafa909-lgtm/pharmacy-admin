import { useEffect, useState } from 'react'
import { Modal } from '../components/Modal'
import { useDashboard } from '../context/DashboardContext'
import { money } from '../lib/format'
import { hashQuery } from '../nav'
import { apiFetch } from '../services/http'

type CustomerActivity = {
  id: string
  action: string
  detail: string
  createdAt: string
  storeId?: string | null
  meta?: Record<string, unknown> | null
  store?: {
    id: string
    code: string
    name: string
    city: string
  } | null
}
export function CustomersPage() {
  const { snapshot, go, reload, notify } = useDashboard()
  const customers = snapshot!.customers
  const preset = hashQuery('customer')
  const [selected, setSelected] = useState(preset || customers[0]?.id || '')
  const [query, setQuery] = useState('')
  const [editOpen, setEditOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    city: '',
    dateOfBirth: '',
    gender: '',
    allergies: '',
  })

  const visible = customers.filter((customer) =>
    `${customer.name} ${customer.email} ${customer.phone} ${customer.city}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  )
  const current = customers.find((customer) => customer.id === selected) ?? visible[0]
  const orders = snapshot!.orders.filter((order) => order.customerId === current?.id)
  const thread = snapshot!.threads.find((item) => item.customerId === current?.id)

  const [activities, setActivities] = useState<CustomerActivity[]>([])
  const [activityLoading, setActivityLoading] = useState(false)
  const [activityError, setActivityError] = useState('')

  useEffect(() => {
    let active = true

    async function loadActivities() {
      if (!current?.id) {
        setActivities([])
        return
      }

      setActivityLoading(true)
      setActivityError('')

      try {
        const result = await apiFetch(
          `/admin/customers/${encodeURIComponent(current.id)}/activities`,
        ) as { activities?: CustomerActivity[] }

        if (active) setActivities(result.activities ?? [])
      } catch (error) {
        if (active) {
          setActivityError(error instanceof Error ? error.message : 'Could not load activities')
          setActivities([])
        }
      } finally {
        if (active) setActivityLoading(false)
      }
    }

    void loadActivities()

    return () => {
      active = false
    }
  }, [current?.id])
  function openEdit() {
    if (!current) return
    setForm({
      name: current.name,
      email: current.email,
      phone: current.phone,
      city: current.city,
      dateOfBirth: current.dateOfBirth ?? '',
      gender: current.gender ?? '',
      allergies: current.allergies ?? '',
    })
    setEditOpen(true)
  }

  async function saveEdit() {
    if (!current) return
    if (!form.name.trim() || !form.email.trim()) {
      notify('Name and email are required')
      return
    }
    setSaving(true)
    try {
      await apiFetch(`/admin/customers/${encodeURIComponent(current.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          city: form.city.trim(),
          dateOfBirth: form.dateOfBirth.trim(),
          gender: form.gender.trim(),
          allergies: form.allergies.trim(),
        }),
      })
      await reload()
      setEditOpen(false)
      notify('Customer account updated')
    } catch (error: unknown) {
      notify(error instanceof Error ? error.message : 'Could not update customer')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Customers</h1>
          <p className="sub">Patients who order from the Hera app and the pharmacy counter.</p>
        </div>
        <span className="count-pill">{visible.length} shown</span>
      </div>
      <section className="split-2">
        <article className="card">
          <div className="table-head">
            <h2>Directory</h2>
            <label className="search">
              <span className="sr-only">Search customers</span>
              <input placeholder="Search name, email, phone, city…" value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Customer</th><th>Phone</th><th>City</th><th>Orders</th><th>Spend</th><th>Joined</th><th>Last Login</th></tr>
              </thead>
              <tbody>
                {visible.map((customer) => (
                  <tr
                    key={customer.id}
                    className={customer.id === current?.id ? 'is-selected' : ''}
                    onClick={() => setSelected(customer.id)}
                  >
                    <td className="id-cell">
                      <div>{customer.name}</div>
                      <div className="mini">{customer.email}</div>
                    </td>
                    <td>{customer.phone || '—'}</td>
                    <td>{customer.city || '—'}</td>
                    <td>{customer.orders}</td>
                    <td>{money(customer.spend)}</td>
                    <td><span className="mini">{customer.since}</span></td>
                    <td><span className="mini">{customer.lastLogin ? new Date(customer.lastLogin).toLocaleString() : "Never"}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visible.length === 0 ? <div className="empty">No customers match.</div> : null}
          </div>
        </article>
        {current ? (
          <article className="card">
            <div className="avatar lg">
              {current.name
                .split(/\s+/)
                .map((part) => part[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
            </div>
            <h2 className="mt">{current.name}</h2>
            <p className="sub">{current.email}</p>
            <div className="profile-stat"><span>Phone</span><b>{current.phone || '—'}</b></div>
            <div className="profile-stat"><span>City</span><b>{current.city || '—'}</b></div>
            {current.dateOfBirth ? (
              <div className="profile-stat"><span>Date of birth</span><b>{current.dateOfBirth}</b></div>
            ) : null}
            {current.gender ? (
              <div className="profile-stat"><span>Gender</span><b>{current.gender}</b></div>
            ) : null}
            {current.allergies ? (
              <div className="profile-stat"><span>Allergies / notes</span><b>{current.allergies}</b></div>
            ) : null}
            {current.addresses && current.addresses.length > 0 ? (
              <div className="profile-stat">
                <span>Delivery places ({current.addresses.length})</span>
                <b className="detail-wrap">
                  {current.addresses
                    .map((a) => `${a.label}: ${[a.street, a.subCity, a.city, a.country].filter(Boolean).join(', ') || a.line}`)
                    .join(' · ')}
                </b>
              </div>
            ) : null}
            <div className="profile-stat"><span>Customer ID</span><b>{current.id}</b></div>
            <div className="profile-stat"><span>Customer since</span><b>{current.since}</b></div>
            <div className="profile-stat"><span>Last login</span><b>{current.lastLogin ? new Date(current.lastLogin).toLocaleString() : "Never logged in"}</b></div>
            <div className="profile-stat"><span>Orders</span><b>{orders.length} in this view</b></div>
            <div className="profile-stat">
              <span>Customer activity history</span>
              <b>{activities.length} recorded activities</b>
            </div>
            <div className="activity-timeline">
              {activityLoading ? <p className="mini">Loading activities...</p> : null}
              {activityError ? <p className="mini">{activityError}</p> : null}
              {!activityLoading && !activityError && activities.length === 0 ? (
                <p className="mini">No activities recorded yet.</p>
              ) : null}
              {activities.map((activity) => (
                <div key={activity.id} className="profile-stat">
                  <span>
                    {activity.action === 'customer.registered'
                      ? 'Account registered'
                      : activity.action === 'customer.login'
                        ? 'Customer login'
                        : activity.action === 'customer.store_selected'
                          ? 'Pharmacy selected'
                          : activity.action === 'customer.profile_updated'
                            ? 'Profile updated'
                            : activity.action}
                  </span>
                  <b>{activity.detail || 'Activity recorded'}</b>
                  {activity.store ? (
                    <span className="mini">
                      Pharmacy: {activity.store.name} ({activity.store.code})
                      {activity.store.city ? ` · ${activity.store.city}` : ''}
                    </span>
                  ) : activity.action === 'customer.store_selected' ? (
                    <span className="mini">Pharmacy details unavailable</span>
                  ) : null}
                  <span className="mini">
                    {new Date(activity.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
            <div className="modal-actions">
              <button className="btn-soft" type="button" onClick={openEdit}>Edit account</button>
              <button className="btn-soft" type="button" onClick={() => go('orders', `customer=${current.id}`)}>View orders</button>
              <button className="btn-dark" type="button" disabled={!thread} onClick={() => thread && go('messages', `thread=${thread.id}`)}>Message</button>
            </div>
          </article>
        ) : null}
      </section>

      <Modal open={editOpen} title="Edit customer account" onClose={() => setEditOpen(false)}>
        <label className="field">
          Full name
          <input
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
        </label>
        <label className="field">
          Email address
          <input
            type="email"
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
          />
        </label>
        <div className="split-2">
          <label className="field">
            Phone
            <input
              value={form.phone}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
            />
          </label>
          <label className="field">
            City
            <input
              value={form.city}
              onChange={(event) => setForm({ ...form, city: event.target.value })}
            />
          </label>
        </div>
        <div className="split-2">
          <label className="field">
            Date of birth
            <input
              value={form.dateOfBirth}
              placeholder="1995-04-12"
              onChange={(event) => setForm({ ...form, dateOfBirth: event.target.value })}
            />
          </label>
          <label className="field">
            Gender
            <input
              value={form.gender}
              placeholder="Male / Female / Other"
              onChange={(event) => setForm({ ...form, gender: event.target.value })}
            />
          </label>
        </div>
        <label className="field">
          Allergies / medical notes
          <input
            value={form.allergies}
            placeholder="Penicillin, Peanuts…"
            onChange={(event) => setForm({ ...form, allergies: event.target.value })}
          />
        </label>
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={() => setEditOpen(false)}>Cancel</button>
          <button className="btn-dark" type="button" disabled={saving} onClick={() => void saveEdit()}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </Modal>
    </>
  )
}
