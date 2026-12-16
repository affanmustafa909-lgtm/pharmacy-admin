import {
  ERP_SIDEBAR_GROUPS,
  type ModuleImplementationStatus,
  type SidebarSubItem,
} from './erpNav'
import type { PageId } from './types'

export type EcosystemCategoryId =
  | 'business-mgmt'
  | 'pharmacy-ops'
  | 'inventory-purchasing'
  | 'finance-accounting'
  | 'reports-analytics'
  | 'staff-admin'

export type SourceAppLabel =
  | 'Hera Admin'
  | 'Customer Operations'
  | 'Rider & Delivery'
  | 'Hera ERP'

export interface EcosystemModuleItem {
  id: string
  label: string
  category: EcosystemCategoryId
  subGroup: string
  sourceApp: SourceAppLabel
  status: ModuleImplementationStatus
  description: string
  adminPage?: PageId
  adminSearch?: string
  unavailableItem?: SidebarSubItem
  ownerOnly?: boolean
}

export interface SystemServiceItem {
  id: string
  name: string
  category: 'Infrastructure' | 'AI & Vision' | 'Messaging' | 'Security' | 'Accounting Engine'
  purpose: string
  consumers: string[]
  statusType: 'database' | 'active' | 'configured'
  adminPage?: PageId
}

export const ECOSYSTEM_CATEGORIES: Array<{
  id: EcosystemCategoryId
  title: string
  subtitle: string
}> = [
  {
    id: 'business-mgmt',
    title: 'Business Management',
    subtitle: 'Executive KPIs, pharmacy branches, customer records, and prescribing doctor directory.',
  },
  {
    id: 'pharmacy-ops',
    title: 'Pharmacy Operations',
    subtitle: 'Orders, POS & counter billing, returns, prescriptions, scanner verification, reviews, chat, riders & shifts.',
  },
  {
    id: 'inventory-purchasing',
    title: 'Inventory & Purchasing',
    subtitle: 'Medicines, FEFO batches, controlled drugs, companies, bin locations, stock transfers, suppliers & GRN.',
  },
  {
    id: 'finance-accounting',
    title: 'Finance & Accounting',
    subtitle: 'Accounting Hub, payments & payouts, Khata credit, cash, bank, receivables, payables, expenses, journals & statements.',
  },
  {
    id: 'reports-analytics',
    title: 'Reports & Analytics',
    subtitle: 'Consolidated operational reports, expiry alerts, profit & batch valuation, and GL-reconciled tax reports.',
  },
  {
    id: 'staff-admin',
    title: 'Staff & Administration',
    subtitle: 'Team roles & permissions, Customer App configuration, immutable audit logs, and system settings.',
  },
]

function navModule(
  sidebarId: string,
  category: EcosystemCategoryId,
  subGroup: string,
  sourceApp: SourceAppLabel = 'Hera ERP',
): EcosystemModuleItem | null {
  for (const g of ERP_SIDEBAR_GROUPS) {
    const found = g.items.find((i) => i.id === sidebarId)
    if (found) {
      return {
        id: `mod-${found.id}`,
        label: found.label,
        category,
        subGroup,
        sourceApp,
        status: found.status,
        description: found.description,
        adminPage: found.page === 'modules' || found.page === 'module-unavailable' ? undefined : found.page,
        adminSearch: found.search,
        unavailableItem: found.page === 'module-unavailable' ? found : undefined,
        ownerOnly: found.ownerOnly,
      }
    }
  }
  return null
}

function compact(items: Array<EcosystemModuleItem | null>): EcosystemModuleItem[] {
  return items.filter((x): x is EcosystemModuleItem => Boolean(x))
}

export const ALL_ECOSYSTEM_MODULES: EcosystemModuleItem[] = compact([
  // 1. Business Management (4)
  navModule('dashboard', 'business-mgmt', 'Overview', 'Hera Admin'),
  navModule('branches', 'business-mgmt', 'Branches & Warehouses', 'Hera Admin'),
  navModule('patients', 'business-mgmt', 'Customers', 'Customer Operations'),
  navModule('doctor-crm', 'business-mgmt', 'Prescribers', 'Hera ERP'),

  // 2. Pharmacy Operations (12)
  navModule('retail-sales', 'pharmacy-ops', 'Orders', 'Customer Operations'),
  navModule('pos-billing', 'pharmacy-ops', 'Counter Billing', 'Hera ERP'),
  navModule('parallel-ops', 'pharmacy-ops', 'Counter Billing', 'Hera Admin'),
  navModule('sales-returns', 'pharmacy-ops', 'Returns', 'Hera ERP'),
  navModule('prescriptions', 'pharmacy-ops', 'Clinical', 'Customer Operations'),
  navModule('scanner-desk', 'pharmacy-ops', 'Clinical Safety', 'Hera Admin'),
  navModule('reviews', 'pharmacy-ops', 'Feedback', 'Customer Operations'),
  navModule('refills', 'pharmacy-ops', 'Retention', 'Customer Operations'),
  navModule('pharmacist-chat', 'pharmacy-ops', 'Consultation', 'Customer Operations'),
  navModule('rd-riders', 'pharmacy-ops', 'Rider & Delivery', 'Rider & Delivery'),
  navModule('rd-overview', 'pharmacy-ops', 'Rider & Delivery', 'Rider & Delivery'),
  navModule('rd-assignments', 'pharmacy-ops', 'Rider & Delivery', 'Rider & Delivery'),
  navModule('rd-board', 'pharmacy-ops', 'Rider & Delivery', 'Rider & Delivery'),
  navModule('rd-cod', 'pharmacy-ops', 'Rider & Delivery', 'Rider & Delivery'),
  navModule('rd-exceptions', 'pharmacy-ops', 'Rider & Delivery', 'Rider & Delivery'),
  navModule('rd-earnings', 'pharmacy-ops', 'Rider & Delivery', 'Rider & Delivery'),
  navModule('shifts', 'pharmacy-ops', 'Cashier & Day Closing', 'Hera ERP'),
  navModule('printing', 'pharmacy-ops', 'Receipts', 'Hera ERP'),

  // 3. Inventory & Purchasing (9)
  navModule('medicines-products', 'inventory-purchasing', 'Catalog & Stock', 'Hera Admin'),
  navModule('controlled-drugs', 'inventory-purchasing', 'Compliance', 'Hera ERP'),
  navModule('companies', 'inventory-purchasing', 'Catalog', 'Hera ERP'),
  navModule('rack-shelf-bin', 'inventory-purchasing', 'Warehouse', 'Hera ERP'),
  navModule('stock-transfer', 'inventory-purchasing', 'Transfers', 'Hera ERP'),
  navModule('suppliers', 'inventory-purchasing', 'Procurement', 'Hera ERP'),
  navModule('po-grn', 'inventory-purchasing', 'Procurement', 'Hera ERP'),
  navModule('purchase-reports', 'inventory-purchasing', 'Procurement', 'Hera ERP'),
  navModule('supplier-payments', 'inventory-purchasing', 'Payments', 'Hera ERP'),

  // 4. Finance & Accounting (11)
  navModule('accounting-hub', 'finance-accounting', 'General Ledger', 'Hera ERP'),
  navModule('payments-payouts', 'finance-accounting', 'Transactions', 'Hera Admin'),
  navModule('khata-credit', 'finance-accounting', 'Customer Credit', 'Hera ERP'),
  navModule('cash', 'finance-accounting', 'Cash & Bank', 'Hera ERP'),
  navModule('bank', 'finance-accounting', 'Cash & Bank', 'Hera ERP'),
  navModule('receivables', 'finance-accounting', 'Ledgers', 'Hera ERP'),
  navModule('payables', 'finance-accounting', 'Ledgers', 'Hera ERP'),
  navModule('expenses', 'finance-accounting', 'Expenses', 'Hera ERP'),
  navModule('journal-vouchers', 'finance-accounting', 'General Ledger', 'Hera ERP'),
  navModule('chart-of-accounts', 'finance-accounting', 'General Ledger', 'Hera ERP'),
  navModule('pl-tb-bs', 'finance-accounting', 'Financial Statements', 'Hera ERP'),

  // 5. Reports & Analytics (6)
  navModule('report-center', 'reports-analytics', 'Operational Reports', 'Hera Admin'),
  navModule('sales-by-period', 'reports-analytics', 'Operational Reports', 'Hera Admin'),
  navModule('consolidated', 'reports-analytics', 'Operational Reports', 'Hera Admin'),
  navModule('expiry-reports', 'reports-analytics', 'Inventory Reports', 'Hera ERP'),
  navModule('profit-reports', 'reports-analytics', 'Financial Reports', 'Hera ERP'),
  navModule('tax-reports', 'reports-analytics', 'Compliance', 'Hera ERP'),

  // 6. Staff & Administration (4)
  navModule('users-roles', 'staff-admin', 'Access Control', 'Hera Admin'),
  navModule('mobile-config', 'staff-admin', 'Mobile App', 'Hera Admin'),
  navModule('audit-logs', 'staff-admin', 'Compliance', 'Hera Admin'),
  navModule('settings', 'staff-admin', 'Configuration', 'Hera Admin'),
])
