import type { Medicine } from '../types'

export type StockAlertLevel = 'out' | 'low'

export interface StockAlert {
  id: string
  level: StockAlertLevel
  medicineId: string
  title: string
  detail: string
}

/**
 * Derives live stock alerts from the medicines already loaded in the dashboard snapshot.
 * A medicine is "out" at 0 units and "low" at or below the configured threshold.
 * Medicines with low-stock alerts switched off are skipped (out-of-stock is always reported).
 */
export function buildStockAlerts(medicines: Medicine[], threshold: number): StockAlert[] {
  const alerts: StockAlert[] = []
  for (const item of medicines) {
    if (item.held) continue
    const store = item.storeName ? ` · ${item.storeName}` : ''
    if (item.stock <= 0) {
      alerts.push({ id: `out-${item.id}`, level: 'out', medicineId: item.id, title: `${item.name} is out of stock`, detail: `0 units left${store}` })
    } else if (item.lowStockAlerts !== false && item.stock <= threshold) {
      alerts.push({ id: `low-${item.id}`, level: 'low', medicineId: item.id, title: `${item.name} is running low`, detail: `${item.stock} left (alert at ${threshold})${store}` })
    }
  }
  return alerts.sort((a, b) => (a.level === b.level ? 0 : a.level === 'out' ? -1 : 1))
}
