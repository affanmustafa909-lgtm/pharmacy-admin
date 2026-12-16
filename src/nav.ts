import type { PageId } from './types'

export const TOP_NAV: { id: PageId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'orders', label: 'Orders' },
  { id: 'payments', label: 'Payments' },
  { id: 'medicines', label: 'Medicines' },
  { id: 'scanner', label: 'Scanner' },
  { id: 'purchasing', label: 'Purchasing' },
  { id: 'pharmacies', label: 'Stores' },
  { id: 'riders', label: 'Rider' },
  { id: 'reports', label: 'Reports' },
]

/** Shown in header + sidebar while a single store workspace is open. */
export const STORE_TOP_NAV: { id: PageId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'orders', label: 'Orders' },
  { id: 'medicines', label: 'Products' },
  { id: 'pharmacies', label: 'Delivery' },
  { id: 'riders', label: 'Rider' },
  { id: 'settings', label: 'Store' },
]

export const PAGE_IDS: PageId[] = [
  'overview',
  'orders',
  'payments',
  'medicines',
  'scanner',
  'reviews',
  'purchasing',
  'prescriptions',
  'customers',
  'pharmacies',
  'riders',
  'team',
  'parallel',
  'reminders',
  'mobile',
  'reports',
  'audit',
  'messages',
  'settings',
  'pos',
  'companies',
  'expiry-reports',
  'controlled',
  'printing',
  'sales-returns',
  'rack-shelf-bin',
  'shifts',
  'khata',
  'accounting-hub',
  'chart-of-accounts',
  'cash',
  'bank',
  'receivables',
  'payables',
  'expenses',
  'journal-vouchers',
  'pl-tb-bs',
  'doctor-crm',
  'tax-reports',
]

export function pageFromHash(hash = window.location.hash): PageId {
  const id = hash.replace('#', '').split('?')[0] as PageId
  return PAGE_IDS.includes(id) ? id : 'overview'
}

export function hashQuery(key: string) {
  const query = window.location.hash.split('?')[1] ?? ''
  return new URLSearchParams(query).get(key) ?? ''
}

export function workspaceFromHash() {
  return hashQuery('workspace')
}

export function buildHash(page: PageId, search = '', workspaceId = '') {
  const params = new URLSearchParams(search)
  if (workspaceId) params.set('workspace', workspaceId)
  else params.delete('workspace')
  const query = params.toString()
  return `#${page}${query ? `?${query}` : ''}`
}
