import { useState } from 'react'
import { Toggle } from '../components/Toggle'
import { useDashboard } from '../context/DashboardContext'
import { formatWhen, money } from '../lib/format'

function formatReminderWhen(value: string) {
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const d = new Date(value)
    if (!Number.isNaN(d.getTime())) return formatWhen(value)
  }
  return value
}

export function RemindersPage() {
  const { snapshot, toggleCampaign, toggleReminder, redeemCare } = useDashboard()
  const care = snapshot!.care
  const [redeemPoints, setRedeemPoints] = useState('100')
  const [redeeming, setRedeeming] = useState(false)
  const reminders = snapshot!.reminders
  const activeCampaigns = care.campaigns.filter((campaign) => campaign.active).length
  const enabledReminders = reminders.filter((r) => r.enabled).length
  const pausedReminders = reminders.length - enabledReminders

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Refill Reminders</h1>
          <p className="sub">Manage patient medication refill schedules and active care campaigns.</p>
        </div>
      </div>

      <section className="metric-grid">
        <article className="card">
          <p className="sub">Total Reminders</p>
          <h2>{reminders.length}</h2>
        </article>
        <article className="card">
          <p className="sub">Enabled Schedules</p>
          <h2>{enabledReminders}</h2>
        </article>
        <article className="card">
          <p className="sub">Paused Schedules</p>
          <h2>{pausedReminders}</h2>
        </article>
        <article className="card">
          <p className="sub">Active Campaigns</p>
          <h2>{activeCampaigns}</h2>
        </article>
      </section>

      <article className="card mt">
        <div className="block-head" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2>Care Points &amp; Desk Redeem</h2>
            <p className="sub">
              Available balance: <strong>{care.points} pts</strong> · Reward value: <strong>{money(care.rewardValue)}</strong>
            </p>
          </div>
          <div className="inline-actions" style={{ flexWrap: 'wrap', gap: 6 }}>
            <input
              type="number"
              min={1}
              max={Math.max(1, care.points)}
              value={redeemPoints}
              onChange={(e) => setRedeemPoints(e.target.value)}
              style={{ width: 96 }}
              aria-label="Care points to redeem"
            />
            <button
              type="button"
              className="btn-dark"
              disabled={redeeming || care.points <= 0 || Number(redeemPoints) <= 0 || Number(redeemPoints) > care.points}
              onClick={async () => {
                const pts = Math.floor(Number(redeemPoints))
                if (!Number.isFinite(pts) || pts <= 0) return
                setRedeeming(true)
                try {
                  await redeemCare(pts)
                } finally {
                  setRedeeming(false)
                }
              }}
            >
              {redeeming ? 'Redeeming…' : 'Redeem Care Points'}
            </button>
          </div>
        </div>
        {care.history.length > 0 ? (
          <div className="mt" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {care.history.slice(0, 6).map((ev) => (
              <div key={ev.id} className="profile-stat">
                <span>{ev.title} · {ev.date}</span>
                <b>{ev.points > 0 ? `+${ev.points}` : ev.points} pts</b>
              </div>
            ))}
          </div>
        ) : null}
      </article>

      {care.campaigns.length > 0 ? (
        <article className="card mt">
          <div className="block-head">
            <div>
              <h2>Offers for patients</h2>
              <p className="sub">Turn a campaign on and it applies to the next eligible order.</p>
            </div>
            <span className="count-pill">{activeCampaigns} active</span>
          </div>
          <div className="offers">
            {care.campaigns.map((campaign) => (
              <div key={campaign.id} className={campaign.active ? 'offer is-on' : 'offer'}>
                <h3>{campaign.title}</h3>
                <p>{campaign.detail}</p>
                <div className="spacer">
                  <span className="mini">{formatReminderWhen(campaign.ends)}</span>
                  <button className={campaign.active ? 'btn-soft' : 'btn-dark'} type="button" onClick={() => void toggleCampaign(campaign.id)}>
                    {campaign.active ? 'Activated' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </article>
      ) : null}

      <article className="card mt">
        <div className="block-head">
          <div>
            <h2>Patient reminders</h2>
            <p className="sub">The same schedules patients manage in the mobile app.</p>
          </div>
          <span className="count-pill">{reminders.length} total</span>
        </div>
        {reminders.length === 0 ? (
          <div className="empty">No patient refill reminders scheduled yet.</div>
        ) : (
          reminders.map((reminder) => (
            <div className="control-row" key={reminder.id}>
              <span className="control-ico">{reminder.adherence}%</span>
              <div>
                <strong>{reminder.medicine}</strong>
                <p>{reminder.customerName} · {formatReminderWhen(reminder.time)} · {reminder.frequency}</p>
              </div>
              <Toggle on={reminder.enabled} label={`${reminder.medicine} for ${reminder.customerName}`} onClick={() => void toggleReminder(reminder.id)} />
            </div>
          ))
        )}
      </article>
    </>
  )
}
