/** Admin contracts. Shaped so a future API can return this snapshot to the dashboard
 * and the same entities can be reconciled with the mobile app (orders, pharmacies, reminders). */

export type PageId =
  | 'overview'
  | 'orders'
  | 'payments'
  | 'medicines'
  | 'purchasing'
  | 'prescriptions'
  | 'customers'
  | 'pharmacies'
  | 'riders'
  | 'team'
  | 'parallel'
  | 'reminders'
  | 'mobile'
  | 'reports'
  | 'audit'
  | 'messages'
  | 'scanner'
  | 'reviews'
  | 'settings'
  | 'pos'
  | 'companies'
  | 'expiry-reports'
  | 'controlled'
  | 'printing'
  | 'sales-returns'
  | 'rack-shelf-bin'
  | 'shifts'
  | 'rider-duty'
  | 'khata'
  | 'accounting-hub'
  | 'chart-of-accounts'
  | 'cash'
  | 'bank'
  | 'receivables'
  | 'payables'
  | 'expenses'
  | 'journal-vouchers'
  | 'pl-tb-bs'
  | 'doctor-crm'
  | 'tax-reports'

export type ProductReviewStatus = 'pending' | 'approved' | 'rejected'

export interface AdminProductReview {
  id: string
  orderId: string
  orderNumber: string
  orderStatus: string
  orderItemId: string
  productId: string | null
  productName: string
  productImageUrl: string
  productStrength: string
  productUnitLabel: string
  storeId: string
  storeName: string
  customerId: string
  customerName: string
  customerEmail: string
  rating: number
  comment: string
  photos: string[]
  status: ProductReviewStatus
  moderationNotes: string
  moderatedBy: string | null
  moderatedAt: string | null
  createdAt: string
  updatedAt: string
}

export type DeskRole = 'OWNER' | 'STORE_MANAGER' | 'PHARMACIST' | 'ORDER_STAFF'

export type InviteStatus = 'pending' | 'accepted' | 'revoked' | 'expired'

export type StoreStatus = 'draft' | 'active' | 'paused' | 'archived'

export type PaymentStatus = 'unpaid' | 'paid' | 'refunded' | 'partially_refunded' | 'pending' | 'failed'

export type OrderActivity = {
  id: string
  label: string
  detail: string
  actor: string
  createdAt: string
}

export type CurrencyCode = 'PKR' | 'USD'
export type AppCurrency = 'Rs' | '$'

export type CurrencyConfig = {
  code: CurrencyCode
  symbol: string
  name: string
  locale: string
  fractionDigits: number
  convertsAmounts: false
  updatedAt: string | null
}

export type MobileConfig = {
  heroLight: string
  heroBold: string
  currency?: AppCurrency
  currencyCode?: CurrencyCode
  currencyConfig?: CurrencyConfig
  quickActions: { id: string; label: string; icon: string; href: string }[]
  deliveryOptions: { id: 'standard' | 'express'; title: string; eta: string; priceLabel: string; highlighted?: boolean }[]
  paymentMethods: {
    id: string
    type: 'apple_pay' | 'card' | 'debit_card' | 'credit_card' | 'cod' | 'other'
    label: string
    detail?: string
  }[]
  aiMessages: { id: string; role: 'assistant' | 'user'; text: string }[]
  tracking: {
    riderName: string
    expressEtaMinutes: number
    standardEtaMinutes: number
    defaultDistanceKm: number
  }
}

export type PromoCode = {
  id: string
  code: string
  label: string
  discount: number
  active: boolean
}

export type OrderStatus =
  | 'placed'
  | 'preparing'
  | 'ready_for_pickup'
  | 'collected'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'

export type PrescriptionStatus = 'pending' | 'needs_clearer_photo' | 'approved' | 'dispensed' | 'rejected'

export interface VerifiedRxItem {
  productId?: string
  name: string
  strength?: string
  quantity?: string
  approvedQty?: number
  packSize?: string
  sku?: string
  unitLabel?: string
  reviewer?: string
  reviewedAt?: string
}

export interface TeamMember {
  id: string
  userId: string
  name: string
  email: string
  deskRole: DeskRole
  canChangePrice: boolean
  canRefund: boolean
  canVerifyMedicines?: boolean
  canModerateProductReviews?: boolean
  createdAt: string
}

export interface StaffInvite {
  id: string
  email: string
  deskRole: DeskRole
  status: InviteStatus
  canChangePrice: boolean
  canRefund: boolean
  canVerifyMedicines?: boolean
  canModerateProductReviews?: boolean
  createdAt: string
  acceptedAt?: string
}

export interface CatalogProduct {
  id: string
  sku: string
  name: string
  strength?: string
  unitLabel: string
  packSize?: string
  price: number
  stock: number
  rxRequired: boolean
}

export interface AdminProfile {
  name: string
  firstName: string
  email: string
  role: string
  roleKey?: 'ADMIN' | 'STAFF' | 'CUSTOMER'
  storeId?: string | null
  deskRole?: DeskRole
  assignedStoreIds?: string[]
  canChangePrice?: boolean
  canRefund?: boolean
  initials: string
}

export interface Metrics {
  netSales: number
  salesDelta: number | null
  ordersToday: number
  ordersDelta: number | null
  refunds: number
  refundsDelta: number | null
  rxRevenue: number
  rxDelta: number | null
  retailRevenue: number
  retailDelta: number | null
  dispensed: number
  capacity: number
}

export interface MonthPoint {
  month: string
  sales: number
  returns: number
}

export interface LocationStat {
  pharmacyId: string
  code: string
  name: string
  revenue: number
  delta: string
  active: boolean
}

export interface AdminOrderItem {
  name: string
  sku: string
  unitPrice: number
  quantity: number
  lineTotal: number
}

export interface AdminOrder {
  id: string
  customerId: string
  customerName: string
  customerEmail?: string
  customerPhone?: string
  pharmacyId: string
  pharmacyName: string
  riderId?: string | null
  riderName?: string | null
  riderPhone?: string | null
  itemSummary: string
  items?: AdminOrderItem[]
  total: number
  status: OrderStatus
  paymentStatus?: PaymentStatus
  channel: string
  deliveryType?: string
  deliveryDistanceKm?: number | null
  paymentLabel?: string
  transactionId?: string | null
  paymentMethod?: string | null
  cardLast4?: string | null
  cardBrand?: string | null
  paidAt?: string | null
  addressLine?: string
  prescriptionNumber?: string
  codExpectedAmount?: number | null
  codCollectedAmount?: number | null
  codCollectedAt?: string | null
  codCollectionNote?: string
  deliveryVerification?: {
    otpRequired?: boolean
    otpVerified?: boolean
    otpVerifiedAt?: string | null
    otpPending?: boolean
    otpExpiresAt?: string | null
    otpSentAt?: string | null
    arrivedAt?: string | null
    emailStatus?: string | null
    emailSentAt?: string | null
    emailError?: string | null
    proofRequired?: boolean
    proofCount?: number
  }
  activities?: OrderActivity[]
  createdAt: string
  productSubtotal?: number
  deliveryCharge?: number
  serviceCharge?: number
  bfpCharge?: number
  discount?: number
  charges?: { kind: string; label: string; amount: number; mode?: string; rate?: number; percentBase?: string | null }[]
}

export interface Medicine {
  id: string
  storeId?: string
  storeName?: string
  name: string
  brand: string
  companyId?: string | null
  companyName?: string
  categoryId?: string | null
  genericName?: string
  strength?: string
  category: string
  barcode?: string
  price: number
  unitLabel: string
  sku: string
  stock: number
  batch: string
  expiry: string
  held: boolean
  onlineSale: boolean
  rxRequired: boolean
  lowStockAlerts: boolean
  description: string
  imageUrl?: string
}

export interface NewMedicineInput {
  storeId: string
  name: string
  brand: string
  companyId?: string
  companyName?: string
  categoryId?: string
  genericName?: string
  strength?: string
  category: string
  barcode?: string
  price: number
  unitLabel: string
  stock: number
  rxRequired: boolean
  imageUrl?: string
  onlineSale?: boolean
  sku?: string
  description?: string
  batch?: string
  expiry?: string
  held?: boolean
  lowStockAlerts?: boolean
}

export interface Prescription {
  id: string
  customerId: string
  customerName: string
  medicineName: string
  prescriber: string
  pharmacyId: string
  pharmacyName: string
  status: PrescriptionStatus
  uploadType?: 'medicine_packaging' | 'prescription' | string
  quantity: string
  submittedAt: string
  updatedAt?: string
  notes: string
  imageUrl?: string
  imageReadable?: boolean
  scannedText?: string
  detectedDetails?: {
    name?: string
    strength?: string
    form?: string
    packSize?: string
    confidence?: number
    unclear?: boolean
  }
  linkedProductId?: string | null
  verifiedItems?: VerifiedRxItem[]
  customerNote?: string
  reviewer?: string
  reviewedAt?: string | null
  orderNumber?: string | null
}

export interface CustomerAddressSummary {
  id: string
  label: string
  line: string
  street?: string
  subCity?: string
  city?: string
  state?: string
  country?: string
  postalCode?: string
}

export interface CustomerAddressSummary {
  id: string
  label: string
  line: string
  street?: string
  subCity?: string
  city?: string
  state?: string
  country?: string
  postalCode?: string
}

export interface Customer {
  id: string
  lastLogin?: string | null
  name: string
  email: string
  phone: string
  city: string
  dateOfBirth?: string
  gender?: string
  allergies?: string
  addresses?: CustomerAddressSummary[]
  orders: number
  spend: number
  status: 'active' | 'inactive'
  since: string
}

export interface PharmacyFee {
  id: string
  kind: string
  label: string
  mode: string
  amount: number
  percentBase?: string | null
  deliveryType?: string | null
  minDistanceKm?: number | null
  maxDistanceKm?: number | null
  perKmRate?: number | null
}

export interface PharmacyLocation {
  id: string
  code?: string
  name: string
  address: string
  city?: string
  country?: string
  /** Admin-configured Pakistan cities/areas this store delivers to. */
  deliveryCities?: string[]
  maxDeliveryDistanceKm?: number | null
  openUntil: string
  pharmacistUserId?: string | null
  mapLat?: number | null
  mapLng?: number | null
  deliveryOptions?: {
    id: string
    type: string
    label: string
    available: boolean
    fee: number
    etaMinutes: number
    deliveryArea: string
  }[]
  weeklyHours?: Record<string, { open: string; close: string } | null>
  closedDays?: string[]
  holidayHours?: unknown[]
  rating: number
  isOpen: boolean
  acceptingOrders?: boolean
  status?: StoreStatus
  ordersToday: number
  revenueToday: number
  pharmacist: string
  phone: string
  fees?: PharmacyFee[]
}

export interface Reminder {
  customerId?: string | null
  id: string
  customerName: string
  medicine: string
  time: string
  frequency: string
  enabled: boolean
  adherence: number
}

export interface Campaign {
  id: string
  title: string
  detail: string
  ends: string
  active: boolean
}

export interface CareEvent {
  id: string
  title: string
  date: string
  points: number
}

export interface CareProgram {
  points: number
  tier: 'Silver' | 'Gold' | 'Platinum'
  memberSince: string
  pointsToNext: number
  nextTier: string
  rewardValue: number
  tiers: Record<'Silver' | 'Gold' | 'Platinum', string[]>
  campaigns: Campaign[]
  history: CareEvent[]
}

export interface ChatMessage {
  id: string
  from: 'patient' | 'staff'
  text: string
  at: string
}

export interface MessageThread {
  id: string
  customerId: string
  name: string
  online: boolean
  unread: number
  storeId?: string | null
  storeName?: string | null
  messages: ChatMessage[]
}

export interface Notice {
  id: string
  title: string
  body: string
  at: string
  read: boolean
  page: PageId
  storeId?: string | null
  kind?: string
}

export interface SettingsState {
  storeName: string
  alertEmail: boolean
  lowStockThreshold: number
  autoApproveRefills: boolean
  showOutOfStock: boolean
  currency: CurrencyCode
  currencyConfig?: CurrencyConfig
}

export interface Payout {
  id: string
  amount: number
  note: string
  at: string
}

export interface DashboardCounts {
  pendingRx: number
  lowStock: number
  expiringBatches: number
  ordersToday: number
}

export interface AdminSnapshot {
  admin: AdminProfile
  metrics: Record<string, Metrics>
  chart: Record<string, MonthPoint[]>
  locations: LocationStat[]
  orders: AdminOrder[]
  medicines: Medicine[]
  prescriptions: Prescription[]
  customers: Customer[]
  pharmacies: PharmacyLocation[]
  reminders: Reminder[]
  care: CareProgram
  threads: MessageThread[]
  notices: Notice[]
  settings: SettingsState
  payouts: Payout[]
  promos?: PromoCode[]
  mobileConfig?: MobileConfig
  currencyConfig?: CurrencyConfig
  dashboardCounts?: DashboardCounts
}
