import type { PageId } from './types'

export type ModuleImplementationStatus = 'implemented' | 'partial' | 'missing'

export type SidebarSubItem = {
  id: string
  label: string
  page: PageId | 'modules' | 'module-unavailable'
  search?: string
  status: ModuleImplementationStatus
  description: string
  ownerOnly?: boolean
}

export type SidebarGroup = {
  id: string
  label: string
  ownerOnly?: boolean
  items: SidebarSubItem[]
}

export const ERP_SIDEBAR_GROUPS: SidebarGroup[] = [
  {
    id: 'business-mgmt',
    label: 'Business Management',
    items: [
      { id: 'dashboard', label: 'Dashboard', page: 'overview', status: 'implemented', description: 'Live sales, orders, Rx vs retail split, low-stock & expiry KPIs.' },
      { id: 'branches', label: 'Pharmacies & Branches', page: 'pharmacies', status: 'implemented', description: 'Pharmacy branches, warehouse hubs, operating hours, delivery zones & fees.', ownerOnly: true },
      { id: 'patients', label: 'Customers', page: 'customers', status: 'implemented', description: 'Customer directory, profiles, order history, allergies & account status.' },
      { id: 'doctor-crm', label: 'Doctor CRM', page: 'doctor-crm', status: 'implemented', description: 'Prescribing doctor directory, clinics & informational referral tracking.' },
    ],
  },
  {
    id: 'pharmacy-ops',
    label: 'Pharmacy Operations',
    items: [
      { id: 'retail-sales', label: 'Orders & Fulfillment', page: 'orders', status: 'implemented', description: 'Full order lifecycle, OTP verification, proof of delivery & status updates.' },
      { id: 'pos-billing', label: 'POS Billing', page: 'pos', status: 'implemented', description: 'Walk-in counter billing, barcode lookup, Khata credit & receipt printing.' },
      { id: 'parallel-ops', label: 'Counter Operations', page: 'parallel', status: 'implemented', description: 'Parallel walk-in POS / Speedy billing alongside incoming Customer App orders.' },
      { id: 'sales-returns', label: 'Sales Returns', page: 'sales-returns', status: 'implemented', description: 'Partial or full order item returns with automatic inventory restock & COGS reversal.' },
      { id: 'prescriptions', label: 'Prescriptions', page: 'prescriptions', status: 'implemented', description: 'Customer prescription photo verification & pharmacist approval.' },
      { id: 'scanner-desk', label: 'Medicine Scanner Verification', page: 'scanner', status: 'implemented', description: 'Pending medicines, duplicates, uncertain scans, info reports & safety monographs.' },
      { id: 'reviews', label: 'Product & Store Reviews', page: 'reviews', status: 'implemented', description: 'Moderate customer product reviews, private review photos & store ratings.' },
      { id: 'refills', label: 'Refill Reminders', page: 'reminders', status: 'implemented', description: 'Automated customer medication refill reminders & care adherence.' },
      { id: 'pharmacist-chat', label: 'Pharmacist Chat', page: 'messages', status: 'implemented', description: 'Live pharmacist-customer consultation threads.' },
      { id: 'shifts', label: 'Shifts & Day Closing', page: 'shifts', status: 'implemented', description: 'Cashier shift open/close register, live cash sales & day-closing reconciliation.' },
      { id: 'printing', label: 'Receipt Printing', page: 'printing', status: 'implemented', description: 'Printable retail & POS order receipts and invoices.' },
    ],
  },
  {
    id: 'rider-delivery',
    label: 'Rider & Delivery',
    items: [
      { id: 'rd-riders', label: 'Rider Directory & Approvals', page: 'riders', search: 'tab=riders', status: 'implemented', description: 'Rider directory, approvals, CNIC/license docs & branch assignments.' },
      { id: 'rd-overview', label: 'Rider Availability & Performance', page: 'riders', search: 'tab=overview', status: 'implemented', description: 'Online/offline availability, active load & delivery performance.' },
      { id: 'rd-assignments', label: 'Rider Assignments', page: 'riders', search: 'tab=assignments', status: 'implemented', description: 'Assign or reassign eligible branch riders to delivery orders.' },
      { id: 'rd-board', label: 'Delivery Monitoring Board', page: 'riders', search: 'tab=board', status: 'implemented', description: 'Live delivery stage board & rider GPS freshness.' },
      { id: 'rd-cod', label: 'COD Wallet & Cash', page: 'riders', search: 'tab=cod', status: 'implemented', description: 'Rider COD cash submissions & branch reconciliation.' },
      { id: 'rd-exceptions', label: 'Delivery Exceptions', page: 'riders', search: 'tab=exceptions', status: 'implemented', description: 'Review and acknowledge failed delivery exceptions.' },
      { id: 'rd-duty', label: 'Rider Duty Shifts', page: 'rider-duty', status: 'implemented', description: 'Schedule rider shifts, monitor active duty/breaks, online status and route progress.' },
      { id: 'rd-earnings', label: 'Rider Earnings & Charges', page: 'payments', status: 'implemented', description: 'Delivery fees, service charges & rider payouts.' },
    ],
  },
  {
    id: 'inventory-purchasing',
    label: 'Inventory & Purchasing',
    items: [
      { id: 'medicines-products', label: 'Medicines & Batches', page: 'medicines', status: 'implemented', description: 'Medicine catalog, pricing, Rx flags, FEFO batches, stock adjustments & CSV import.' },
      { id: 'controlled-drugs', label: 'Controlled Drugs', page: 'controlled', status: 'implemented', description: 'Rx-required & controlled medicine register linked to prescription verification.' },
      { id: 'companies', label: 'Companies', page: 'companies', status: 'implemented', description: 'Pharmaceutical manufacturers & brands linked to your catalog.', ownerOnly: true },
      { id: 'rack-shelf-bin', label: 'Rack / Shelf / Bin', page: 'rack-shelf-bin', status: 'implemented', description: 'Physical rack, shelf and bin location mapping per medicine.' },
      { id: 'stock-transfer', label: 'Stock Transfers', page: 'purchasing', search: 'tab=transfers', status: 'implemented', description: 'Inter-branch stock transfer dispatch & receiving between pharmacies.' },
      { id: 'suppliers', label: 'Suppliers', page: 'purchasing', status: 'implemented', description: 'Vendor & supplier directory for pharmacy purchasing.' },
      { id: 'po-grn', label: 'Purchase Orders & GRN', page: 'purchasing', search: 'tab=purchases', status: 'implemented', description: 'Purchase invoices & goods received notes (GRN) with stock sync.' },
      { id: 'purchase-reports', label: 'Purchase Reports', page: 'purchasing', search: 'tab=purchases', status: 'implemented', description: 'Purchase invoice history, GRN receipts & supplier totals.' },
      { id: 'supplier-payments', label: 'Supplier Payments', page: 'purchasing', search: 'tab=purchases', status: 'implemented', description: 'Supplier balance & payment recording on purchase invoices.' },
    ],
  },
  {
    id: 'finance-accounting',
    label: 'Finance & Accounting',
    items: [
      { id: 'accounting-hub', label: 'Accounting Hub', page: 'accounting-hub', status: 'implemented', description: 'Central financial overview, GL balances, automated purchase/COGS postings & ledger.', ownerOnly: true },
      { id: 'payments-payouts', label: 'Payments & Payouts', page: 'payments', status: 'implemented', description: 'Order payments, delivery/service charges & rider payouts.' },
      { id: 'khata-credit', label: 'Khata / Credit', page: 'khata', status: 'implemented', description: 'Customer credit accounts, POS credit sales, limits, recoveries & ledgers.' },
      { id: 'cash', label: 'Cash Management', page: 'cash', status: 'implemented', description: 'Cash register inflows/outflows, adjustments & POS shift cash reconciliation.' },
      { id: 'bank', label: 'Bank Management', page: 'bank', status: 'implemented', description: 'Multiple bank accounts, deposits, withdrawals, transfers & reconciliation.' },
      { id: 'receivables', label: 'Receivables', page: 'receivables', status: 'implemented', description: 'Customer Khata outstanding balances, collections & GL 1110 reconciliation.' },
      { id: 'payables', label: 'Payables', page: 'payables', status: 'implemented', description: 'Supplier outstanding invoices, partial payments & GL 2010 reconciliation.' },
      { id: 'expenses', label: 'Expenses', page: 'expenses', status: 'implemented', description: 'Expense categories, approvals, cash/bank payments & GL posting.' },
      { id: 'journal-vouchers', label: 'Journal / Vouchers', page: 'journal-vouchers', status: 'implemented', description: 'Journal, payment, receipt & contra vouchers with balanced-entry & reversal rules.', ownerOnly: true },
      { id: 'chart-of-accounts', label: 'Chart of Accounts', page: 'chart-of-accounts', status: 'implemented', description: 'Assets, liabilities, equity, revenue & expense accounts with parent/child hierarchy.', ownerOnly: true },
      { id: 'pl-tb-bs', label: 'Financial Statements & Valuation', page: 'pl-tb-bs', status: 'implemented', description: 'Trial Balance, Profit & Loss, Balance Sheet & FEFO Inventory Valuation.', ownerOnly: true },
    ],
  },
  {
    id: 'reports-analytics',
    label: 'Reports & Analytics',
    items: [
      { id: 'report-center', label: 'Report Center', page: 'reports', status: 'implemented', description: 'Downloadable operational & financial CSV reports.' },
      { id: 'sales-by-period', label: 'Sales by Period', page: 'reports', status: 'implemented', description: '3-month, 6-month & yearly sales breakdowns.' },
      { id: 'consolidated', label: 'Consolidated Reports', page: 'reports', status: 'implemented', description: 'All-branch consolidated summary across Hera pharmacies.', ownerOnly: true },
      { id: 'expiry-reports', label: 'Expiry Reports', page: 'expiry-reports', status: 'implemented', description: 'Expired & near-expiry stock report with 30/60/90-day filters and CSV export.' },
      { id: 'profit-reports', label: 'Profit & Valuation Reports', page: 'pl-tb-bs', status: 'implemented', description: 'Gross Profit, COGS, Margin %, Net Profit & batch stock valuation.', ownerOnly: true },
      { id: 'tax-reports', label: 'Tax & GST Reports', page: 'tax-reports', status: 'implemented', description: 'Transaction tax summary reconciled with GL 2110, 1230 & 5150 plus CSV export.', ownerOnly: true },
    ],
  },
  {
    id: 'staff-admin',
    label: 'Staff & Administration',
    items: [
      { id: 'users-roles', label: 'Team & Access', page: 'team', status: 'implemented', description: 'Staff invitations, store assignments & granular verification/moderation permissions.' },
      { id: 'mobile-config', label: 'Customer App Content', page: 'mobile', status: 'implemented', description: 'Customer App banners, announcements, promos & delivery/payment labels.', ownerOnly: true },
      { id: 'audit-logs', label: 'Activity & Audit Logs', page: 'audit', status: 'implemented', description: 'Business activity trail across orders, inventory, scanner & finance.', ownerOnly: true },
      { id: 'settings', label: 'Business Settings', page: 'settings', status: 'implemented', description: 'System currency (PKR/USD), store setup & operational preferences.', ownerOnly: true },
    ],
  },
]

export const EXTRA_OPERATIONAL_MODULES: Array<{
  id: PageId
  label: string
  category: string
  status: ModuleImplementationStatus
  description: string
  ownerOnly?: boolean
}> = [
  { id: 'scanner', label: 'Medicine Scanner Verification', category: 'Pharmacy Operations', status: 'implemented', description: 'Pending medicines, duplicates, uncertain scans, info reports & clinical safety.' },
  { id: 'reviews', label: 'Product & Store Reviews', category: 'Pharmacy Operations', status: 'implemented', description: 'Moderate customer product reviews, photos, ratings & store feedback.' },
  { id: 'riders', label: 'Delivery & Riders', category: 'Pharmacy Operations', status: 'implemented', description: 'Approve rider applications, assign branches, track deliveries & reconcile COD.' },
  { id: 'messages', label: 'Pharmacist Chat', category: 'Pharmacy Operations', status: 'implemented', description: 'Live customer-to-pharmacist consultation threads.' },
  { id: 'mobile', label: 'Mobile App Configuration', category: 'Staff & Administration', status: 'implemented', description: 'Customer App banners, AI welcome messages & home layout.', ownerOnly: true },
]
