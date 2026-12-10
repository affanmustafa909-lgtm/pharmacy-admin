import { useEffect, useMemo, useRef, useState } from 'react'
import type { AdminSnapshot } from '../types'
import { buildStockAlerts, type StockAlert } from './stockAlerts'

const SOUND_KEY = 'hera-admin-sound'

function readSound(): boolean {
  try {
    return window.localStorage.getItem(SOUND_KEY) !== 'off'
  } catch {
    return true
  }
}

let audio: AudioContext | null = null

/** Short two-tone chime. Browsers only allow audio after a user click, so failures are ignored. */
function chime(kind: 'order' | 'alert') {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    audio = audio ?? new Ctx()
    const ctx = audio
    if (ctx.state === 'suspended') void ctx.resume()
    const tones = kind === 'order' ? [660, 880] : [440, 330]
    tones.forEach((freq, index) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const start = ctx.currentTime + index * 0.16
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.24)
    })
  } catch {
    /* sound is optional */
  }
}

/**
 * Watches every snapshot refresh (the dashboard polls every few seconds) and
 * announces new orders and newly raised stock alerts with a toast and a chime.
 */
export function useLiveAlerts(snapshot: AdminSnapshot | null, notify: (text: string) => void) {
  const [soundOn, setSoundOn] = useState(readSound)
  const seenOrders = useRef<Set<string> | null>(null)
  const seenAlerts = useRef<Set<string> | null>(null)
  const soundRef = useRef(soundOn)
  soundRef.current = soundOn

  const threshold = snapshot?.settings.lowStockThreshold ?? 12
  const alerts: StockAlert[] = useMemo(
    () => (snapshot ? buildStockAlerts(snapshot.medicines, threshold) : []),
    [snapshot, threshold],
  )

  useEffect(() => {
    if (!snapshot) return
    const orderIds = new Set(snapshot.orders.map((order) => order.id))
    const alertIds = new Set(alerts.map((alert) => alert.id))

    if (seenOrders.current === null || seenAlerts.current === null) {
      seenOrders.current = orderIds
      seenAlerts.current = alertIds
      return
    }

    const freshOrders = snapshot.orders.filter((order) => !seenOrders.current!.has(order.id))
    const freshAlerts = alerts.filter((alert) => !seenAlerts.current!.has(alert.id))
    seenOrders.current = orderIds
    seenAlerts.current = alertIds

    if (freshOrders.length > 0) {
      const first = freshOrders[0]
      notify(
        freshOrders.length === 1
          ? `New order ${first.id} · ${first.customerName} · $${first.total.toFixed(2)}`
          : `${freshOrders.length} new orders received`,
      )
      if (soundRef.current) chime('order')
    }
    if (freshAlerts.length > 0) {
      const worst = freshAlerts.find((alert) => alert.level === 'out') ?? freshAlerts[0]
      notify(freshAlerts.length === 1 ? worst.title : `${worst.title} (+${freshAlerts.length - 1} more stock alerts)`)
      if (soundRef.current) chime('alert')
    }
  }, [snapshot, alerts, notify])

  const unreadNotices = snapshot?.notices.filter((notice) => !notice.read).length ?? 0
  const badge = unreadNotices + alerts.length

  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s*/, '')
    document.title = badge > 0 ? `(${badge}) ${base}` : base
    return () => {
      document.title = base
    }
  }, [badge])

  const toggleSound = () => {
    setSoundOn((current) => {
      const next = !current
      try {
        window.localStorage.setItem(SOUND_KEY, next ? 'on' : 'off')
      } catch {
        /* ignore */
      }
      if (next) chime('order')
      return next
    })
  }

  return { alerts, badge, soundOn, toggleSound }
}
