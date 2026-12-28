export interface AuthUser {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  isPlatformAdmin: boolean;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface RestaurantSummary {
  id: string;
  name: string;
  slug: string;
  status: string;
  myRole?: string;
}

export interface RestaurantSettingsDetails {
  id: string;
  currency: string;
  timezone: string;
  locale: string;
  taxInclusivePrices: boolean;
  allowOnlineOrders: boolean;
  allowCashPayments: boolean;
  upiVpa: string | null;
  upiPayeeName: string | null;
  invoicePrefix: string;
  defaultGstType: GstType;
}

export interface RestaurantDetails extends RestaurantSummary {
  legalName: string | null;
  email: string | null;
  phone: string | null;
  gstin: string | null;
  logoUrl: string | null;
  settings: RestaurantSettingsDetails | null;
}

export interface BranchSummary {
  id: string;
  restaurantId: string;
  name: string;
  code: string;
  email?: string | null;
  phone?: string | null;
  addressLine1?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  timezone: string;
  gstin?: string | null;
  upiVpa?: string | null;
  upiPayeeName?: string | null;
  googleReviewUrl?: string | null;
  latitude?: string | number | null;
  longitude?: string | number | null;
  dineInMaxDistanceMeters?: number;
  deliveryMaxDistanceKm?: string | number;
  allowDeliveryOrders?: boolean;
  deliveryToken?: string | null;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface BranchContextSummary {
  branch: BranchSummary;
  membershipId: string;
  tenantRole: string | null;
  branchRole: string | null;
  permissions: string[];
}

export type TableStatus = 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'OUT_OF_SERVICE';
export type TableSessionStatus = 'OPEN' | 'BILL_REQUESTED' | 'CLOSED';
export type WaiterCallStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
export type OrderType = 'DINE_IN' | 'DELIVERY';
export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'READY'
  | 'SERVED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REJECTED';
export type OrderItemStatus =
  | 'PLACED'
  | 'PREPARING'
  | 'READY'
  | 'SERVED'
  | 'CANCELLED';
export type KitchenTicketStatus = 'PENDING' | 'PREPARING' | 'READY' | 'SERVED' | 'CANCELLED';

export interface BranchTable {
  id: string;
  branchId: string;
  tableNumber: string;
  label: string | null;
  capacity: number;
  floorArea: string | null;
  status: TableStatus;
  isActive: boolean;
  activeSession: {
    id: string;
    status: TableSessionStatus;
    guestCount: number | null;
    assignedWaiterId: string | null;
    openedAt: string;
  } | null;
}

export interface AssignableWaiter {
  userId: string;
  name: string;
  tenantRole: string;
  branchRole: string | null;
}

export interface BranchSessionSummary {
  id: string;
  branchId: string;
  tableId: string;
  status: TableSessionStatus;
  guestCount: number | null;
  customerPhone: string | null;
  notes: string | null;
  assignedWaiterId: string | null;
  assignedWaiter: { id: string; name: string } | null;
  openedAt: string;
  closedAt: string | null;
  table: {
    id: string;
    tableNumber: string;
    label: string | null;
    floorArea: string | null;
  };
  ordersCount: number;
  unresolvedOrdersCount: number;
  openWaiterCallsCount: number;
  billTotal: string;
  currency: string;
  canCloseNormally: boolean;
}

export interface WaiterCallRecord {
  id: string;
  branchId: string;
  tableId: string;
  tableSessionId: string;
  reason: string | null;
  status: WaiterCallStatus;
  acknowledgedByUserId: string | null;
  acknowledgedAt: string | null;
  resolvedByUserId: string | null;
  resolvedAt: string | null;
  createdAt: string;
  table: {
    id: string;
    tableNumber: string;
    label: string | null;
    floorArea?: string | null;
  };
}

export interface StaffOrderItem {
  id: string;
  menuItemId: string;
  variantId: string | null;
  itemName: string;
  variantName: string | null;
  quantity: number;
  unitPrice: string;
  totalPrice: string;
  specialInstructions: string | null;
  status: OrderItemStatus;
  addons: Array<{
    id: string;
    addonId: string;
    addonName: string;
    quantity: number;
    unitPrice: string;
    totalPrice: string;
  }>;
}

export interface StaffOrder {
  id: string;
  restaurantId: string;
  branchId: string;
  tableId: string | null;
  tableSessionId: string | null;
  invoiceId?: string | null;
  orderNumber: string;
  orderType?: OrderType;
  status: OrderStatus;
  deliveryAddress?: string | null;
  distanceMeters?: number | null;
  subtotalAmount: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  currency: string;
  specialInstructions: string | null;
  customerWhatsapp: string | null;
  placedAt: string;
  acceptedAt: string | null;
  preparingAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  rejectedAt: string | null;
  table: {
    id: string;
    tableNumber: string;
    label: string | null;
  } | null;
  items: StaffOrderItem[];
  kitchenTickets: Array<{
    id: string;
    ticketNumber: string;
    status: KitchenTicketStatus;
    stationId: string | null;
    estimatedPrepMinutes: number | null;
  }>;
}

export interface DetailedTableSession extends BranchSessionSummary {
  orders: StaffOrder[];
  waiterCalls: WaiterCallRecord[];
  summary: {
    ordersCount: number;
    unresolvedOrdersCount: number;
    unresolvedOrderIds: string[];
    openWaiterCallsCount: number;
    billTotal: string;
    currency: string;
    canCloseNormally: boolean;
  };
}

export interface KitchenStation {
  id: string;
  name: string;
  code: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface KitchenTicket {
  id: string;
  branchId: string;
  orderId: string;
  stationId: string | null;
  ticketNumber: string;
  status: KitchenTicketStatus;
  estimatedPrepMinutes: number | null;
  createdAt: string;
  station: { id: string; name: string; code: string } | null;
  order: {
    id: string;
    orderNumber: string;
    orderType?: OrderType;
    deliveryAddress?: string | null;
    status: OrderStatus;
    specialInstructions: string | null;
    placedAt: string;
    table: { id: string; tableNumber: string; label: string | null } | null;
  };
  items: Array<{
    id: string;
    status: OrderItemStatus;
    orderItem: StaffOrderItem;
  }>;
}

export type DietaryType = 'VEG' | 'NON_VEG' | 'EGG' | 'VEGAN';
export type SpiceLevel = 'NONE' | 'MILD' | 'MEDIUM' | 'HOT' | 'EXTRA_HOT';
export type AllergenType =
  | 'GLUTEN'
  | 'DAIRY'
  | 'NUTS'
  | 'PEANUTS'
  | 'SOY'
  | 'EGGS'
  | 'FISH'
  | 'SHELLFISH'
  | 'SESAME'
  | 'MUSTARD'
  | 'SULFITES';

export interface MenuRecord {
  id: string;
  name: string;
  description: string | null;
  isDefault: boolean;
  isPublished: boolean;
  displayOrder: number;
}

export interface MenuCategoryRecord {
  id: string;
  name: string;
  description: string | null;
  menuId: string | null;
  displayOrder: number;
  isActive: boolean;
}

export interface BranchMenuItem {
  id: string;
  categoryId: string;
  category?: {
    id: string;
    name: string;
    displayOrder: number;
    isActive: boolean;
    menuId: string | null;
  };
  name: string;
  description: string | null;
  basePrice: string;
  effectivePrice: string;
  priceOverride: string | null;
  dietaryType: DietaryType;
  spiceLevel: SpiceLevel;
  prepTimeMinutes: number | null;
  isPublished: boolean;
  isActive: boolean;
  isAvailable: boolean;
  isSoldOut: boolean;
  isOrderable: boolean;
  displayOrder: number;
  variants: Array<{
    id: string;
    name: string;
    price: string;
    isDefault: boolean;
    isAvailable: boolean;
  }>;
  addons: Array<{
    id: string;
    name: string;
    price: string;
    isAvailable: boolean;
    maxQuantity: number;
  }>;
  allergens?: Array<{
    id: string;
    allergen: AllergenType;
    notes: string | null;
  }>;
}

export interface BranchMenuResponse {
  branchId: string;
  categories: Array<
    MenuCategoryRecord & {
      items: BranchMenuItem[];
    }
  >;
  items: BranchMenuItem[];
}

export interface TableQrDetails {
  tableId: string;
  tableNumber: string;
  tokenId: string;
  token: string;
  qrUrl: string;
  dataUrl: string;
  expiresAt: string | null;
  createdAt: string;
}

export type TenantRole = 'OWNER' | 'RESTAURANT_ADMIN';
export type BranchRole =
  | 'BRANCH_MANAGER'
  | 'CASHIER'
  | 'WAITER'
  | 'KITCHEN'
  | 'INVENTORY_MANAGER';

export interface RestaurantMembershipRecord {
  id: string;
  role: TenantRole | null;
  status: string;
  joinedAt: string | null;
  user: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    status: string;
  };
  branchMemberships: Array<{
    id: string;
    branchId: string;
    role: BranchRole;
    isActive: boolean;
    branch: { id: string; name: string; code: string };
  }>;
}

export type GstType = 'CGST_SGST' | 'IGST' | 'EXEMPT';
export type InvoiceStatus =
  | 'DRAFT'
  | 'ISSUED'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'VOID'
  | 'REFUNDED';
export type PaymentMethod =
  | 'CASH'
  | 'CARD'
  | 'UPI_INTENT'
  | 'UPI_QR'
  | 'GATEWAY_LINK'
  | 'OTHER';
export type PaymentProviderType =
  | 'RAZORPAY'
  | 'CASHFREE'
  | 'UPI_DEEP_LINK'
  | 'MANUAL_CASH'
  | 'DEV_SANDBOX';
export type PaymentStatus =
  | 'CREATED'
  | 'PENDING'
  | 'AUTHORIZED'
  | 'CAPTURED'
  | 'FAILED'
  | 'PARTIALLY_REFUNDED'
  | 'REFUNDED';

export interface TaxRate {
  id: string;
  name: string;
  ratePercent: string;
  gstType: GstType;
  hsnSacCode: string | null;
  branchId: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export interface InvoicePaymentRecord {
  id: string;
  provider: PaymentProviderType;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: string;
  tipAmount: string;
  currency: string;
  providerOrderId: string | null;
  paymentLinkUrl: string | null;
  upiUri: string | null;
  upiQrDataUrl: string | null;
  referenceNumber: string | null;
  failureReason: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface InvoiceRefundRecord {
  id: string;
  paymentId: string;
  amount: string;
  reason: string;
  status: string;
  createdAt: string;
}

export interface InvoiceRecord {
  id: string;
  restaurantId: string;
  branchId: string;
  tableSessionId: string | null;
  orderId?: string | null;
  invoiceNumber: string;
  status: InvoiceStatus;
  currency: string;
  sellerLegalName: string;
  sellerTradeName: string;
  sellerGstin: string | null;
  branchName: string;
  branchAddress: string | null;
  tableNumber: string | null;
  taxRateNameSnapshot: string | null;
  taxRatePercentSnapshot: string;
  gstType: GstType;
  subtotalAmount: string;
  discountAmount: string;
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  taxAmount: string;
  tipAmount: string;
  totalAmount: string;
  paidAmount: string;
  refundedAmount: string;
  balanceDue: string;
  issuedAt: string;
  paidAt: string | null;
  items: Array<{
    id: string;
    description: string;
    hsnSacCode: string | null;
    quantity: number;
    unitPrice: string;
    taxableAmount: string;
    cgstAmount: string;
    sgstAmount: string;
    igstAmount: string;
    totalAmount: string;
  }>;
  payments: InvoicePaymentRecord[];
  refunds: InvoiceRefundRecord[];
}

export type NotificationCategory =
  | 'UTILITY'
  | 'MARKETING'
  | 'STAFF_ALERT'
  | 'SERVICE_RECOVERY';

export type NotificationStatus =
  | 'QUEUED'
  | 'PROCESSING'
  | 'SENT'
  | 'DELIVERED'
  | 'READ'
  | 'FAILED'
  | 'SKIPPED_OPTED_OUT'
  | 'SKIPPED_NO_CONSENT'
  | 'SKIPPED_DISABLED';

export interface NotificationPreferenceRecord {
  id: string;
  restaurantId: string;
  branchId: string | null;
  whatsappEnabled: boolean;
  notifyOrderConfirmation: boolean;
  notifyOrderAccepted: boolean;
  notifyOrderPreparing: boolean;
  notifyOrderReady: boolean;
  notifyWaiterAlert: boolean;
  notifyBill: boolean;
  notifyPaymentReceipt: boolean;
  notifyFeedbackRequest: boolean;
  notifyServiceRecovery: boolean;
  marketingEnabled: boolean;
  staffAlertWhatsappNumber: string | null;
  ownerAlertWhatsappNumber: string | null;
  metaPhoneNumberId: string | null;
}

export interface NotificationLogRecord {
  id: string;
  eventType: string;
  category: NotificationCategory;
  recipientPhone: string;
  templateName: string;
  renderedBody: string;
  status: NotificationStatus;
  attemptCount: number;
  providerMessageId: string | null;
  lastError: string | null;
  skipReason: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
}

export interface CampaignDispatchResult {
  queuedCount: number;
  skippedOptOutCount: number;
  skippedNoConsentCount: number;
  totalCustomersEvaluated: number;
}

export type InventoryUnit =
  | 'GRAM'
  | 'KILOGRAM'
  | 'MILLILITER'
  | 'LITER'
  | 'PIECE'
  | 'PACKET';

export type StockMovementType =
  | 'OPENING_STOCK'
  | 'PURCHASE_RECEIPT'
  | 'ORDER_DEDUCTION'
  | 'ORDER_REVERSAL'
  | 'MANUAL_ADJUSTMENT'
  | 'WASTAGE';

export type StockShortagePolicy =
  | 'BLOCK_ORDER_ACCEPTANCE'
  | 'ALLOW_NEGATIVE_WITH_ALERT'
  | 'DISABLED';

export type StockReversalPolicy =
  | 'ALWAYS_REVERSE'
  | 'REVERSE_BEFORE_PREPARING_ONLY'
  | 'NEVER_AUTO_REVERSE';

export interface InventoryCategoryRecord {
  id: string;
  name: string;
  description: string | null;
  displayOrder: number;
  isActive: boolean;
}

export interface InventoryItemRecord {
  id: string;
  name: string;
  sku: string | null;
  unit: InventoryUnit;
  defaultReorderLevel: string;
  isActive: boolean;
  category: { id: string; name: string } | null;
}

export interface BranchInventoryStockRecord {
  inventoryItemId: string;
  name: string;
  sku: string | null;
  unit: InventoryUnit;
  category: { id: string; name: string } | null;
  currentQuantity: string;
  reorderLevel: string;
  lastUnitCost: string | null;
  isLowStock: boolean;
  lowStockAlertActive: boolean;
  lastLowStockAlertAt: string | null;
}

export interface SupplierRecord {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  isActive: boolean;
}

export interface RecipeRecord {
  id: string;
  menuItemId: string;
  variantId: string | null;
  yieldQuantity: string;
  notes: string | null;
  isActive: boolean;
  menuItem: { id: string; name: string };
  variant: { id: string; name: string } | null;
  items: Array<{
    id: string;
    inventoryItemId: string;
    quantityRequired: string;
    unit: InventoryUnit;
    inventoryItem: { id: string; name: string; unit: InventoryUnit };
  }>;
}

export interface StockMovementRecord {
  id: string;
  inventoryItemId: string;
  movementType: StockMovementType;
  quantityDelta: string;
  unit: InventoryUnit;
  balanceBefore: string;
  balanceAfter: string;
  isNegativeOverride: boolean;
  referenceNumber: string | null;
  reason: string | null;
  createdAt: string;
  inventoryItem: { id: string; name: string; unit: InventoryUnit };
}

export interface PurchaseOrderRecord {
  id: string;
  invoiceNumber: string | null;
  status: 'DRAFT' | 'RECEIVED' | 'CANCELLED';
  totalCost: string;
  orderedAt: string;
  receivedAt: string | null;
  supplier: { id: string; name: string } | null;
  items: Array<{
    id: string;
    inventoryItemId: string;
    quantity: string;
    unit: InventoryUnit;
    unitCost: string;
    lineTotal: string;
    inventoryItem: { id: string; name: string; unit: InventoryUnit };
  }>;
}

export interface InventoryPolicyRecord {
  stockShortagePolicy: StockShortagePolicy;
  cancelStockReversalPolicy: StockReversalPolicy;
  autoMarkSoldOutOnLowStock: boolean;
}

export type ReportGranularity = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface DashboardReportResponse {
  currency: string;
  timezone: string;
  todayDate: string;
  today: {
    salesAmount: string;
    netCollectedAmount: string;
    totalOrders: number;
    completedOrders: number;
    pendingOrders: number;
    activeTables: number;
    totalTables: number;
  };
  summary: {
    currency: string;
    totalOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    grossSales: string;
    averageOrderValue: string;
    discountTotal: string;
    taxableTotal: string;
    cgstTotal: string;
    sgstTotal: string;
    igstTotal: string;
    taxTotal: string;
    capturedPaymentsTotal: string;
    tipTotal: string;
    refundTotal: string;
    netCollected: string;
  };
  revenueTrend: Array<{
    period: string;
    ordersCount: number;
    completedCount: number;
    cancelledCount: number;
    grossSales: string;
    discountTotal: string;
    taxTotal: string;
    refundTotal: string;
    netCollected: string;
  }>;
  branchPerformance: Array<{
    branchId: string;
    branchName: string;
    branchCode: string;
    ordersCount: number;
    completedCount: number;
    cancelledCount: number;
    grossSales: string;
    taxTotal: string;
    netCollected: string;
  }>;
  paymentBreakdown: Array<{
    method: PaymentMethod;
    count: number;
    capturedAmount: string;
    tipAmount: string;
  }>;
  bestSellingItems: Array<{
    menuItemId: string;
    itemName: string;
    categoryId: string;
    categoryName: string;
    quantitySold: number;
    revenue: string;
  }>;
  categoryBreakdown: Array<{
    categoryId: string;
    categoryName: string;
    quantitySold: number;
    revenue: string;
  }>;
  inventoryOverview: {
    trackedBranchStocksCount: number;
    lowStockCount: number;
    lowStockItems: Array<{
      branchName: string;
      itemName: string;
      unit: InventoryUnit;
      currentQuantity: string;
      reorderLevel: string;
    }>;
  };
  staffPerformance: Array<{
    userId: string;
    name: string;
    ordersHandled: number;
    salesHandled: string;
    waiterCallsResolved: number;
  }>;
  customerStats: {
    totalRestaurantCustomers: number;
    activeCustomersInPeriod: number;
    repeatCustomersInPeriod: number;
    marketingOptedInCount: number;
  };
}

export interface DailySalesSummaryRecord {
  id: string;
  branchId: string;
  summaryDate: string;
  timezone: string;
  totalOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  grossSales: string;
  taxTotal: string;
  refundTotal: string;
  netCollected: string;
  summarySentAt: string | null;
  branch?: { id: string; name: string; code: string };
}

export type ServiceRecoveryStatus =
  | 'NONE'
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'RESOLVED';

export interface CustomerFeedbackRecord {
  id: string;
  branchId: string;
  rating: number;
  foodRating: number | null;
  serviceRating: number | null;
  comment: string | null;
  customerName: string | null;
  customerPhone: string | null;
  tableNumberSnapshot: string | null;
  googleReviewUrlShown: string | null;
  googleReviewInvitedAt: string | null;
  googleReviewClickedAt: string | null;
  recoveryStatus: ServiceRecoveryStatus;
  recoveryNotes: string | null;
  resolvedAt: string | null;
  createdAt: string;
  branch?: { id: string; name: string; code: string };
}

export interface FeedbackSummaryResponse {
  totalCount: number;
  averageRating: number;
  ratingDistribution: Record<number, number>;
  recovery: {
    pendingCount: number;
    inProgressCount: number;
    resolvedCount: number;
  };
  googleReviews: {
    invitedCount: number;
    clickedCount: number;
    clickThroughRatePercent: number;
  };
}

export interface PlatformRestaurantRecord {
  id: string;
  name: string;
  legalName: string | null;
  slug: string;
  email: string | null;
  phone: string | null;
  gstin: string | null;
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'CANCELLED';
  createdAt: string;
  updatedAt: string;
  _count?: {
    branches: number;
    memberships: number;
  };
}
