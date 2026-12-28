export type OrderType = 'DINE_IN' | 'DELIVERY';
export type DietaryType = 'VEG' | 'NON_VEG' | 'EGG' | 'VEGAN';
export type SpiceLevel = 'NONE' | 'MILD' | 'MEDIUM' | 'HOT' | 'EXTRA_HOT';
export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'READY'
  | 'SERVED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REJECTED';

export interface TaxSummary {
  name: string;
  ratePercent: number;
  gstType: string;
  taxInclusivePrices: boolean;
}

export interface QrResolutionResponse {
  qrTokenId: string;
  restaurant: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    currency: string;
    taxInclusivePrices: boolean;
    allowOnlineOrders: boolean;
    allowCashPayments: boolean;
  };
  branch: {
    id: string;
    name: string;
    code: string;
    timezone: string;
    googleReviewUrl?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    dineInMaxDistanceMeters?: number;
    deliveryMaxDistanceKm?: number;
    allowDeliveryOrders?: boolean;
  };
  taxSummary?: TaxSummary;
  table: {
    id: string;
    tableNumber: string;
    label: string | null;
    capacity: number;
    floorArea: string | null;
    status: string;
  };
  activeSession: {
    id: string;
    status: 'OPEN' | 'BILL_REQUESTED' | 'CLOSED';
    guestCount: number | null;
    openedAt: string;
  } | null;
}

export interface MenuCategory {
  id: string;
  name: string;
  description: string | null;
  displayOrder: number;
}

export interface MenuItemVariant {
  id: string;
  name: string;
  price: string;
  isDefault: boolean;
  isAvailable: boolean;
}

export interface MenuItemAddon {
  id: string;
  name: string;
  price: string;
  isAvailable: boolean;
  maxQuantity: number;
}

export interface MenuItemImage {
  id: string;
  url: string;
  altText: string | null;
  isPrimary: boolean;
}

export interface MenuItemAllergen {
  id: string;
  allergen: string;
  notes: string | null;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  category: { id: string; name: string };
  name: string;
  description: string | null;
  basePrice: string;
  effectivePrice: string;
  dietaryType: DietaryType;
  spiceLevel: SpiceLevel;
  prepTimeMinutes: number | null;
  isSoldOut: boolean;
  isOrderable: boolean;
  variants: MenuItemVariant[];
  addons: MenuItemAddon[];
  images: MenuItemImage[];
  allergens: MenuItemAllergen[];
}

export interface PublicBranchMenuResponse {
  restaurant: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    currency: string;
    taxInclusivePrices: boolean;
  };
  branch: {
    id: string;
    name: string;
    code: string;
    timezone: string;
    googleReviewUrl?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    dineInMaxDistanceMeters?: number;
    deliveryMaxDistanceKm?: number;
    allowDeliveryOrders?: boolean;
  };
  categories: MenuCategory[];
  items: MenuItem[];
}

export interface CustomerOrderItemAddon {
  id: string;
  addonId: string;
  addonName: string;
  quantity: number;
  unitPrice: string;
  totalPrice: string;
}

export interface CustomerOrderItem {
  id: string;
  menuItemId: string;
  variantId: string | null;
  itemName: string;
  variantName: string | null;
  quantity: number;
  unitPrice: string;
  totalPrice: string;
  specialInstructions: string | null;
  status: string;
  addons: CustomerOrderItemAddon[];
}

export interface CustomerOrder {
  id: string;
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
  placedAt: string;
  items: CustomerOrderItem[];
}

export interface SessionOrdersResponse extends QrResolutionResponse {
  orders: CustomerOrder[];
}

export interface DeliveryResolutionResponse {
  deliveryToken: string;
  restaurant: QrResolutionResponse['restaurant'];
  branch: QrResolutionResponse['branch'] & {
    addressLine1?: string | null;
    city?: string | null;
    state?: string | null;
    postalCode?: string | null;
  };
  taxSummary?: TaxSummary;
}

export interface DeliveryOrdersResponse extends DeliveryResolutionResponse {
  orders: CustomerOrder[];
}

export interface PlaceOrderPayload {
  idempotencyKey: string;
  customerName?: string;
  whatsappNumber: string;
  whatsappOrderUpdatesConsent: boolean;
  whatsappMarketingConsent?: boolean;
  specialInstructions?: string;
  orderType?: OrderType;
  deliveryAddress?: string;
  customerLatitude?: number;
  customerLongitude?: number;
  items: {
    menuItemId: string;
    variantId?: string;
    quantity: number;
    specialInstructions?: string;
    addons?: { addonId: string; quantity: number }[];
  }[];
}

export interface CustomerInvoice {
  id: string;
  invoiceNumber: string;
  status: 'DRAFT' | 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'VOID' | 'REFUNDED';
  currency: string;
  sellerLegalName: string;
  sellerGstin: string | null;
  gstType: 'CGST_SGST' | 'IGST' | 'EXEMPT';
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
  balanceDue: string;
  payments: Array<{
    id: string;
    provider: string;
    method: string;
    status: string;
    amount: string;
    upiUri: string | null;
    upiQrDataUrl: string | null;
    paymentLinkUrl: string | null;
  }>;
}

export interface SubmitFeedbackPayload {
  idempotencyKey?: string;
  rating: number;
  foodRating?: number;
  serviceRating?: number;
  comment?: string;
  customerName?: string;
  customerPhone?: string;
}

export interface FeedbackSubmissionResponse {
  isDuplicate: boolean;
  feedback: {
    id: string;
    rating: number;
    comment: string | null;
    recoveryStatus: 'NONE' | 'PENDING' | 'IN_PROGRESS' | 'RESOLVED';
    createdAt: string;
  };
  googleReview: {
    enabled: boolean;
    url: string | null;
    invitationMessage: string | null;
  };
}
