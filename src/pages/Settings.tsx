import { useEffect, useState } from 'react'
import { Toggle } from '../components/Toggle'
import { useDashboard } from '../context/DashboardContext'
import {
  getCurrencyConfig,
  normalizeCurrencyCode,
  setAppCurrency,
  type CurrencyCode,
} from '../lib/currency'
import { usesRemoteApi } from '../services/api'
import { apiFetch } from '../services/http'

const CURRENCY_OPTIONS: Array<{ code: CurrencyCode; label: string; hint: string }> = [
  { code: 'PKR', label: 'PKR (Rs)', hint: 'Pakistani Rupee' },
  { code: 'USD', label: 'USD ($)', hint: 'US Dollar' },
]

function CurrencySettingsCard() {
  const { snapshot, reload, notify, currencyCode } = useDashboard()
  const isAdmin = snapshot?.admin.roleKey === 'ADMIN'
  const active = normalizeCurrencyCode(
    snapshot?.currencyConfig?.code ??
      snapshot?.settings.currencyConfig?.code ??
      snapshot?.settings.currency ??
      currencyCode ??
      getCurrencyConfig().code,
  )
  const activeConfig = getCurrencyConfig()
  const [saving, setSaving] = useState(false)

  if (!isAdmin) {
    return (
      <article className="card">
        <h2>Currency</h2>
        <p className="sub">
          System currency is managed by the pharmacy administrator. Active display:{' '}
          {activeConfig.symbol} ({active}).
        </p>
      </article>
    )
  }

  async function saveCurrency(code: CurrencyCode) {
    if (saving || code === active) return
    setSaving(true)
    try {
      const payload = (await apiFetch('/admin/currency', {
        method: 'PUT',
        body: JSON.stringify({ currency: code }),
      })) as { currency?: { code: string; symbol: string; name?: string } }
      setAppCurrency(payload.currency ?? code)
      await reload()
      notify(`Currency updated to ${code}. Portal, customer app, and rider app will use ${code}.`)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not update currency')
    } finally {
      setSaving(false)
    }
  }

  return (
    <article className="card">
      <h2>Currency settings</h2>
      <p className="sub">
        Global system currency for the admin portal, customer app, and rider app. Changing this updates
        display formatting everywhere. Existing order and payment amounts are not converted.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        {CURRENCY_OPTIONS.map((option) => (
          <button
            key={option.code}
            type="button"
            className={active === option.code ? 'btn-dark' : 'btn-ghost'}
            aria-pressed={active === option.code}
            disabled={saving}
            onClick={() => void saveCurrency(option.code)}
            title={option.hint}
          >
            {option.label}
          </button>
        ))}
      </div>
      <div className="profile-stat" style={{ marginTop: 12 }}>
        <span>Active</span>
        <b>
          {active} · {activeConfig.symbol} · {activeConfig.name}
        </b>
      </div>
    </article>
  )
}

export function SettingsPage() {
  const { snapshot, updateSettings, updatePharmacy, setPharmacyOpen, activeStore, activeStoreId } = useDashboard()
  const settings = snapshot!.settings
  const storeMeds = snapshot!.medicines.filter((medicine) => !activeStoreId || medicine.storeId === activeStoreId)
  const low = storeMeds.filter((medicine) => medicine.lowStockAlerts && medicine.stock <= settings.lowStockThreshold)
  const [threshold, setThreshold] = useState(String(settings.lowStockThreshold))
  const [name, setName] = useState(settings.storeName)
  const [details, setDetails] = useState({
    name: activeStore?.name ?? '',
    address: activeStore?.address ?? '',
    openUntil: activeStore?.openUntil ?? '',
    phone: activeStore?.phone ?? '',
    pharmacist: activeStore?.pharmacist ?? '',
  })

  useEffect(() => {
    setThreshold(String(settings.lowStockThreshold))
    setName(settings.storeName)
  }, [settings.lowStockThreshold, settings.storeName])

  useEffect(() => {
    if (!activeStore) return
    setDetails({
      name: activeStore.name,
      address: activeStore.address,
      openUntil: activeStore.openUntil,
      phone: activeStore.phone,
      pharmacist: activeStore.pharmacist,
    })
  }, [activeStore])

  if (activeStore && activeStoreId) {
    return (
      <>
        <div className="page-head">
          <div>
            <h1>Store Settings</h1>
            <p className="sub">Name, address, opening time, pharmacist, and whether this store accepts app orders.</p>
          </div>
        </div>
        <section className="split-2">
          <article className="card">
            <h2>{activeStore.name}</h2>
            <label className="field">Store name
              <input value={details.name} onChange={(event) => setDetails({ ...details, name: event.target.value })} />
            </label>
            <label className="field">Address
              <input value={details.address} onChange={(event) => setDetails({ ...details, address: event.target.value })} />
            </label>
            <label className="field">Open until
              <input value={details.openUntil} onChange={(event) => setDetails({ ...details, openUntil: event.target.value })} placeholder="9:00 PM" />
            </label>
            <label className="field">Phone
              <input value={details.phone} onChange={(event) => setDetails({ ...details, phone: event.target.value })} />
            </label>
            <label className="field">Pharmacist
              <input value={details.pharmacist} onChange={(event) => setDetails({ ...details, pharmacist: event.target.value })} />
            </label>
            <div className="modal-actions">
              <button
                className="btn-dark"
                type="button"
                onClick={() => void updatePharmacy(activeStoreId, details)}
              >
                Save store
              </button>
            </div>
            <div className="setting-row">
              <div>
                <strong>Store open flag</strong>
                <p>{activeStore.isOpen ? 'Marked open for eligibility checks.' : 'Marked closed — not shoppable until reopened.'}</p>
              </div>
              <Toggle
                on={activeStore.isOpen}
                label={`Open flag at ${activeStore.name}`}
                onClick={() => void setPharmacyOpen(activeStoreId, !activeStore.isOpen)}
              />
            </div>
            <div className="setting-row">
              <div>
                <strong>Accepting app orders</strong>
                <p>
                  {activeStore.acceptingOrders
                    ? 'Customers can place orders when hours/status also allow it.'
                    : 'Order intake paused even if the store is marked open.'}
                </p>
              </div>
              <Toggle
                on={Boolean(activeStore.acceptingOrders)}
                label={`Accepting orders at ${activeStore.name}`}
                onClick={() =>
                  void updatePharmacy(activeStoreId, {
                    acceptingOrders: !activeStore.acceptingOrders,
                    ...(activeStore.acceptingOrders ? {} : { isOpen: true }),
                  })
                }
              />
            </div>
          </article>
          <article className="card">
            <h2>Stock alerts</h2>
            <label className="field">Low-stock threshold
              <input inputMode="numeric" value={threshold} onChange={(event) => setThreshold(event.target.value)} />
            </label>
            <p className="sub">{low.length} watched {low.length === 1 ? 'product is' : 'products are'} at or under this threshold for this store.</p>
            <div className="modal-actions">
              <button
                className="btn-dark"
                type="button"
                onClick={() => void updateSettings({ lowStockThreshold: Number(threshold) })}
              >
                Save threshold
              </button>
            </div>
            <div className="profile-stat"><span>Store code</span><b>{activeStore.code ?? '—'}</b></div>
            <div className="profile-stat"><span>Products</span><b>{storeMeds.length}</b></div>
            <div className="profile-stat"><span>Orders today</span><b>{activeStore.ordersToday}</b></div>
          </article>
        </section>
        <section style={{ marginTop: 16 }}>
          <CurrencySettingsCard />
        </section>
        <AccountCard />
      </>
    )
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="sub">Preferences for this admin session. Open a store from Stores to edit that pharmacy’s hours and details.</p>
        </div>
      </div>
      <section className="split-2">
        <article className="card">
          <h2>Store</h2>
          <label className="field">Display name
            <input value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="field">Low-stock threshold
            <input inputMode="numeric" value={threshold} onChange={(event) => setThreshold(event.target.value)} />
          </label>
          <p className="sub">{low.length} watched {low.length === 1 ? 'medicine is' : 'medicines are'} at or under this threshold.</p>
          <div className="modal-actions">
            <button
              className="btn-dark"
              type="button"
              onClick={() => void updateSettings({ storeName: name.trim() || settings.storeName, lowStockThreshold: Number(threshold) })}
            >
              Save changes
            </button>
          </div>
          <div className="setting-row">
            <div>
              <strong>Email alerts</strong>
              <p>Send low-stock and new prescription notices to {snapshot!.admin.email}.</p>
            </div>
            <Toggle on={settings.alertEmail} label="Email alerts" onClick={() => void updateSettings({ alertEmail: !settings.alertEmail })} />
          </div>
          <div className="setting-row">
            <div>
              <strong>Auto-approve refills</strong>
              <p>Refills from known prescribers skip the manual queue.</p>
            </div>
            <Toggle on={settings.autoApproveRefills} label="Auto-approve refills" onClick={() => void updateSettings({ autoApproveRefills: !settings.autoApproveRefills })} />
          </div>
          <div className="setting-row">
            <div>
              <strong>Show out-of-stock items</strong>
              <p>Keep unavailable medicines visible in the mobile catalog.</p>
            </div>
            <Toggle on={settings.showOutOfStock} label="Show out of stock" onClick={() => void updateSettings({ showOutOfStock: !settings.showOutOfStock })} />
          </div>
        </article>
        <CurrencySettingsCard />
        <article className="card">
          <h2>API connection</h2>
          <p className="sub">
            This dashboard is connected to the shared pharmacy API at http://localhost:4000.
          </p>
          <div className="profile-stat"><span>Mode</span><b>{usesRemoteApi() ? 'Remote API' : 'Local'}</b></div>
          <div className="profile-stat"><span>Signed in as</span><b>{snapshot!.admin.name}</b></div>
          <div className="profile-stat"><span>Role</span><b>{snapshot!.admin.role}</b></div>
          <div className="profile-stat"><span>Store name</span><b>{settings.storeName}</b></div>
        </article>
      </section>
      <AccountCard />
    </>
  )
}

function AccountCard() {
  const { snapshot, notify } = useDashboard()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)

  async function save() {
    if (saving) return
    const email = newEmail.trim()
    if (currentPassword.length < 8) return notify('Enter your current password')
    if (!email && !newPassword) return notify('Enter a new email or a new password')
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return notify('Enter a valid email')
    if (newPassword) {
      if (newPassword.length < 8) return notify('New password must be at least 8 characters')
      if (newPassword !== confirm) return notify('New passwords do not match')
    }
    setSaving(true)
    try {
      await apiFetch('/auth/change-credentials', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newEmail: email || undefined, newPassword: newPassword || undefined }),
      })
      setCurrentPassword('')
      setNewEmail('')
      setNewPassword('')
      setConfirm('')
      notify('Saved. Please log out and sign in again with the new details.')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="card" style={{ marginTop: 16, maxWidth: 520 }}>
      <h2>My account</h2>
      <p className="sub">Signed in as {snapshot?.admin.email}. Change your email or password here.</p>
      <label className="field">Current password
        <input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
      </label>
      <label className="field">New email (optional)
        <input type="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} />
      </label>
      <label className="field">New password (optional)
        <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
      </label>
      <label className="field">Confirm new password
        <input type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
      </label>
      <div className="modal-actions">
        <button className="btn-dark" type="button" disabled={saving} onClick={() => { void save() }}>
          {saving ? 'Saving…' : 'Save account'}
        </button>
      </div>
    </section>
  )
}
