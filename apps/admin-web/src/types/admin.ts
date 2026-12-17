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

export interface BranchSummary {
  id: string;
  restaurantId: string;
  name: string;
  code: string;
  timezone: string;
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
  tableId: string;
  tableSessionId: string;
  orderNumber: string;
  status: OrderStatus;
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
  };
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
    status: OrderStatus;
    specialInstructions: string | null;
    placedAt: string;
    table: { id: string; tableNumber: string; label: string | null };
  };
  items: Array<{
    id: string;
    status: OrderItemStatus;
    orderItem: StaffOrderItem;
  }>;
}

export interface BranchMenuItem {
  id: string;
  name: string;
  effectivePrice: string;
  isAvailable: boolean;
  isSoldOut: boolean;
  variants: Array<{ id: string; name: string; price: string; isDefault: boolean; isAvailable: boolean }>;
  addons: Array<{ id: string; name: string; price: string; isAvailable: boolean; maxQuantity: number }>;
}

export interface BranchMenuResponse {
  categories: Array<{
    id: string;
    name: string;
    items: BranchMenuItem[];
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
  tableSessionId: string;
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
