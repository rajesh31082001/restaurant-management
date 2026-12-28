import { useAuthStore } from '@/stores/auth-store';
import { apiRequest } from './api-client';
import type {
  AssignableWaiter,
  AuthTokens,
  AuthUser,
  BranchContextSummary,
  BranchInventoryStockRecord,
  BranchMenuItem,
  BranchMenuResponse,
  BranchRole,
  BranchSessionSummary,
  BranchSummary,
  BranchTable,
  CampaignDispatchResult,
  CustomerFeedbackRecord,
  DailySalesSummaryRecord,
  DashboardReportResponse,
  DetailedTableSession,
  DietaryType,
  FeedbackSummaryResponse,
  GstType,
  InventoryCategoryRecord,
  InventoryItemRecord,
  InventoryPolicyRecord,
  InventoryUnit,
  InvoicePaymentRecord,
  InvoiceRecord,
  KitchenStation,
  KitchenTicket,
  MenuCategoryRecord,
  MenuRecord,
  NotificationLogRecord,
  NotificationPreferenceRecord,
  NotificationStatus,
  OrderItemStatus,
  OrderStatus,
  PaymentMethod,
  PaymentProviderType,
  PlatformRestaurantRecord,
  PurchaseOrderRecord,
  RecipeRecord,
  ReportGranularity,
  RestaurantDetails,
  RestaurantMembershipRecord,
  RestaurantSummary,
  ServiceRecoveryStatus,
  SpiceLevel,
  StaffOrder,
  StockMovementRecord,
  StockMovementType,
  SupplierRecord,
  TableQrDetails,
  TableStatus,
  TaxRate,
  TenantRole,
  WaiterCallRecord,
  WaiterCallStatus,
} from '@/types/admin';

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(
    /\/+$/,
    '',
  ) || '/api/v1';

export interface LoginPayload {
  email: string;
  password: string;
}

export interface OrderItemInputPayload {
  menuItemId: string;
  variantId?: string;
  quantity: number;
  specialInstructions?: string;
  addons?: Array<{ addonId: string; quantity: number }>;
}

export const adminApi = {
  login: (payload: LoginPayload) =>
    apiRequest<{ user: AuthUser; tokens: AuthTokens }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: (refreshToken?: string) =>
    apiRequest<void>('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    }),

  listRestaurants: async (): Promise<RestaurantSummary[]> => {
    const memberships = await apiRequest<
      Array<
        | {
            tenantRole?: string;
            restaurant: RestaurantSummary;
          }
        | RestaurantSummary
      >
    >('/restaurants');

    return memberships.map((entry) =>
      'restaurant' in entry && entry.restaurant
        ? {
            id: entry.restaurant.id,
            name: entry.restaurant.name,
            slug: entry.restaurant.slug,
            status: entry.restaurant.status,
            myRole: entry.tenantRole ?? entry.restaurant.myRole,
          }
        : (entry as RestaurantSummary),
    );
  },

  listBranches: (restaurantId: string) =>
    apiRequest<BranchSummary[]>(`/restaurants/${restaurantId}/branches`),

  getRestaurantDetails: (restaurantId: string) =>
    apiRequest<RestaurantDetails>(`/restaurants/${restaurantId}`),

  updateRestaurantDetails: (
    restaurantId: string,
    payload: {
      name?: string;
      legalName?: string;
      email?: string;
      phone?: string;
      gstin?: string;
      settings?: {
        timezone?: string;
        taxInclusivePrices?: boolean;
        allowOnlineOrders?: boolean;
        allowCashPayments?: boolean;
        upiVpa?: string;
        upiPayeeName?: string;
        invoicePrefix?: string;
        defaultGstType?: GstType;
      };
    },
  ) =>
    apiRequest<RestaurantDetails>(`/restaurants/${restaurantId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  createBranch: (
    restaurantId: string,
    payload: {
      name: string;
      code: string;
      email?: string;
      phone?: string;
      addressLine1?: string;
      city?: string;
      state?: string;
      postalCode?: string;
      timezone?: string;
      gstin?: string;
      upiVpa?: string;
      upiPayeeName?: string;
      latitude?: number;
      longitude?: number;
      dineInMaxDistanceMeters?: number;
      deliveryMaxDistanceKm?: number;
      allowDeliveryOrders?: boolean;
    },
  ) =>
    apiRequest<BranchSummary>(`/restaurants/${restaurantId}/branches`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateBranchDetails: (
    branchId: string,
    payload: {
      name?: string;
      email?: string;
      phone?: string;
      addressLine1?: string;
      city?: string;
      state?: string;
      postalCode?: string;
      timezone?: string;
      gstin?: string;
      upiVpa?: string;
      upiPayeeName?: string;
      googleReviewUrl?: string | null;
      latitude?: number | null;
      longitude?: number | null;
      dineInMaxDistanceMeters?: number;
      deliveryMaxDistanceKm?: number;
      allowDeliveryOrders?: boolean;
    },
  ) =>
    apiRequest<BranchSummary>(`/branches/${branchId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getBranchContext: (branchId: string) =>
    apiRequest<BranchContextSummary>(`/branches/${branchId}/context`),

  regenerateDeliveryLink: (branchId: string) =>
    apiRequest<BranchSummary>(`/branches/${branchId}/delivery-link/regenerate`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  // Tables, Sessions & Waiter Calls
  listTables: (branchId: string) =>
    apiRequest<BranchTable[]>(`/branches/${branchId}/tables`),

  createTable: (
    branchId: string,
    payload: {
      tableNumber: string;
      label?: string;
      capacity?: number;
      floorArea?: string;
      generateQr?: boolean;
    },
  ) =>
    apiRequest<BranchTable>(`/branches/${branchId}/tables`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTable: (
    branchId: string,
    tableId: string,
    payload: {
      tableNumber?: string;
      label?: string;
      capacity?: number;
      floorArea?: string;
      status?: TableStatus;
      isActive?: boolean;
    },
  ) =>
    apiRequest<BranchTable>(`/branches/${branchId}/tables/${tableId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getTableQr: (branchId: string, tableId: string) =>
    apiRequest<TableQrDetails>(`/branches/${branchId}/tables/${tableId}/qr`),

  regenerateTableQr: (branchId: string, tableId: string) =>
    apiRequest<TableQrDetails>(
      `/branches/${branchId}/tables/${tableId}/qr/regenerate`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    ),

  downloadTableQr: async (
    branchId: string,
    tableId: string,
    format: 'png' | 'svg' = 'png',
  ) => {
    const token = useAuthStore.getState().tokens?.accessToken;
    const response = await fetch(
      `${API_BASE}/branches/${branchId}/tables/${tableId}/qr/download?format=${format}`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
    );
    if (!response.ok) {
      throw new Error('Failed to download table QR code');
    }
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="([^"]+)"/.exec(disposition);
    const fileName = match?.[1] ?? `table-qr.${format}`;

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  },

  listAssignableWaiters: (branchId: string) =>
    apiRequest<AssignableWaiter[]>(`/branches/${branchId}/staff/waiters`),

  listBranchSessions: (branchId: string, activeOnly = true) =>
    apiRequest<BranchSessionSummary[]>(
      `/branches/${branchId}/sessions?activeOnly=${String(activeOnly)}`,
    ),

  getBranchSession: (branchId: string, sessionId: string) =>
    apiRequest<DetailedTableSession>(
      `/branches/${branchId}/sessions/${sessionId}`,
    ),

  openTableSession: (
    branchId: string,
    tableId: string,
    payload: { guestCount?: number; notes?: string; assignedWaiterId?: string },
  ) =>
    apiRequest(`/branches/${branchId}/tables/${tableId}/sessions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  assignWaiter: (
    branchId: string,
    sessionId: string,
    assignedWaiterId: string | null,
  ) =>
    apiRequest(`/branches/${branchId}/sessions/${sessionId}/assign-waiter`, {
      method: 'PATCH',
      body: JSON.stringify({ assignedWaiterId }),
    }),

  requestBill: (branchId: string, sessionId: string, notes?: string) =>
    apiRequest(`/branches/${branchId}/sessions/${sessionId}/request-bill`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),

  closeSession: (
    branchId: string,
    sessionId: string,
    payload: { notes?: string; force?: boolean; forceReason?: string },
  ) =>
    apiRequest<{ status: string; forced: boolean }>(
      `/branches/${branchId}/sessions/${sessionId}/close`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  listWaiterCalls: (branchId: string, status?: WaiterCallStatus) =>
    apiRequest<WaiterCallRecord[]>(
      status
        ? `/branches/${branchId}/waiter-calls?status=${status}`
        : `/branches/${branchId}/waiter-calls`,
    ),

  acknowledgeWaiterCall: (branchId: string, callId: string) =>
    apiRequest<WaiterCallRecord>(
      `/branches/${branchId}/waiter-calls/${callId}/acknowledge`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  resolveWaiterCall: (branchId: string, callId: string) =>
    apiRequest<WaiterCallRecord>(
      `/branches/${branchId}/waiter-calls/${callId}/resolve`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  // Menu & Orders
  getBranchMenu: async (branchId: string): Promise<BranchMenuResponse> => {
    const raw = await apiRequest<{
      branchId: string;
      categories: Array<MenuCategoryRecord & { items?: BranchMenuItem[] }>;
      items?: BranchMenuItem[];
    }>(`/branches/${branchId}/menu`);

    const flatItems =
      raw.items ?? raw.categories.flatMap((category) => category.items ?? []);

    const itemsByCategory = new Map<string, BranchMenuItem[]>();
    for (const item of flatItems) {
      const list = itemsByCategory.get(item.categoryId) ?? [];
      list.push(item);
      itemsByCategory.set(item.categoryId, list);
    }

    return {
      branchId: raw.branchId,
      items: flatItems,
      categories: raw.categories.map((category) => ({
        ...category,
        items: category.items ?? itemsByCategory.get(category.id) ?? [],
      })),
    };
  },

  listMenus: (restaurantId: string) =>
    apiRequest<MenuRecord[]>(`/restaurants/${restaurantId}/menus`),

  createMenu: (
    restaurantId: string,
    payload: {
      name: string;
      description?: string;
      isDefault?: boolean;
      displayOrder?: number;
    },
  ) =>
    apiRequest<MenuRecord>(`/restaurants/${restaurantId}/menus`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  setMenuPublished: (
    restaurantId: string,
    menuId: string,
    isPublished: boolean,
  ) =>
    apiRequest<MenuRecord>(`/restaurants/${restaurantId}/menus/${menuId}/publish`, {
      method: 'PATCH',
      body: JSON.stringify({ isPublished }),
    }),

  createMenuCategory: (
    restaurantId: string,
    payload: {
      name: string;
      description?: string;
      menuId?: string;
      displayOrder?: number;
      isActive?: boolean;
    },
  ) =>
    apiRequest<MenuCategoryRecord>(
      `/restaurants/${restaurantId}/menu/categories`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  deleteMenuCategory: (restaurantId: string, categoryId: string) =>
    apiRequest<void>(
      `/restaurants/${restaurantId}/menu/categories/${categoryId}`,
      {
        method: 'DELETE',
      },
    ),

  createMenuItem: (
    restaurantId: string,
    payload: {
      categoryId: string;
      name: string;
      description?: string;
      basePrice: number;
      dietaryType?: DietaryType;
      spiceLevel?: SpiceLevel;
      prepTimeMinutes?: number;
      isPublished?: boolean;
      isActive?: boolean;
      variants?: Array<{ name: string; price: number; isDefault?: boolean }>;
      addons?: Array<{ name: string; price: number }>;
    },
  ) =>
    apiRequest<BranchMenuItem>(`/restaurants/${restaurantId}/menu/items`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMenuItem: (
    restaurantId: string,
    itemId: string,
    payload: {
      categoryId?: string;
      name?: string;
      description?: string;
      basePrice?: number;
      dietaryType?: DietaryType;
      spiceLevel?: SpiceLevel;
      prepTimeMinutes?: number;
      isPublished?: boolean;
      isActive?: boolean;
    },
  ) =>
    apiRequest<BranchMenuItem>(
      `/restaurants/${restaurantId}/menu/items/${itemId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    ),

  setMenuItemPublished: (
    restaurantId: string,
    itemId: string,
    isPublished: boolean,
  ) =>
    apiRequest<BranchMenuItem>(
      `/restaurants/${restaurantId}/menu/items/${itemId}/publish`,
      {
        method: 'PATCH',
        body: JSON.stringify({ isPublished }),
      },
    ),

  deleteMenuItem: (restaurantId: string, itemId: string) =>
    apiRequest<void>(`/restaurants/${restaurantId}/menu/items/${itemId}`, {
      method: 'DELETE',
    }),

  upsertBranchItemAvailability: (
    branchId: string,
    itemId: string,
    payload: {
      isAvailable?: boolean;
      isSoldOut?: boolean;
      priceOverride?: number | null;
    },
  ) =>
    apiRequest<BranchMenuItem>(
      `/branches/${branchId}/menu/items/${itemId}/availability`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    ),

  applyMultiCuisineMenu: (restaurantId: string) =>
    apiRequest<{
      menuId: string;
      menuName: string;
      categoriesCreated: number;
      itemsCreated: number;
      skippedItems: number;
    }>(`/restaurants/${restaurantId}/menu/templates/multi-cuisine`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  listOrders: (
    branchId: string,
    params: { activeOnly?: boolean; orderType?: 'DINE_IN' | 'DELIVERY'; limit?: number } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.activeOnly !== undefined) qs.set('activeOnly', String(params.activeOnly));
    if (params.orderType !== undefined) qs.set('orderType', params.orderType);
    if (params.limit !== undefined) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ items: StaffOrder[]; meta: { total: number } }>(
      `/branches/${branchId}/orders${suffix}`,
    );
  },

  createStaffOrder: (
    branchId: string,
    payload: {
      tableId: string;
      idempotencyKey: string;
      specialInstructions?: string;
      items: OrderItemInputPayload[];
    },
  ) =>
    apiRequest<{ isDuplicate: boolean; order: StaffOrder }>(
      `/branches/${branchId}/orders`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  addItemsToOrder: (
    branchId: string,
    orderId: string,
    payload: { items: OrderItemInputPayload[]; notes?: string },
  ) =>
    apiRequest<StaffOrder>(`/branches/${branchId}/orders/${orderId}/items`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  acceptOrder: (
    branchId: string,
    orderId: string,
    payload: { stationId?: string; estimatedPrepMinutes?: number } = {},
  ) =>
    apiRequest(`/branches/${branchId}/orders/${orderId}/accept`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  rejectOrder: (branchId: string, orderId: string, reason: string) =>
    apiRequest(`/branches/${branchId}/orders/${orderId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  cancelOrder: (branchId: string, orderId: string, reason: string) =>
    apiRequest(`/branches/${branchId}/orders/${orderId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  transitionOrderStatus: (
    branchId: string,
    orderId: string,
    status: OrderStatus,
    reason?: string,
  ) =>
    apiRequest<StaffOrder>(`/branches/${branchId}/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    }),

  // Kitchen Stations & Tickets
  listKitchenStations: (branchId: string) =>
    apiRequest<KitchenStation[]>(`/branches/${branchId}/kitchen/stations`),

  listKitchenTickets: (branchId: string, stationId?: string) =>
    apiRequest<KitchenTicket[]>(
      stationId
        ? `/branches/${branchId}/kitchen/tickets?stationId=${stationId}`
        : `/branches/${branchId}/kitchen/tickets`,
    ),

  updateTicketStatus: (
    branchId: string,
    ticketId: string,
    status: 'PREPARING' | 'READY' | 'SERVED',
  ) =>
    apiRequest<KitchenTicket>(
      `/branches/${branchId}/kitchen/tickets/${ticketId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
    ),

  updateTicketItemStatus: (
    branchId: string,
    ticketId: string,
    ticketItemId: string,
    status: OrderItemStatus,
  ) =>
    apiRequest<KitchenTicket>(
      `/branches/${branchId}/kitchen/tickets/${ticketId}/items/${ticketItemId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
    ),

  // Staff directory (when membership:read / membership:manage is granted)
  listBranchMemberships: (branchId: string) =>
    apiRequest<
      Array<{
        id: string;
        role: string;
        isActive: boolean;
        membership: {
          id: string;
          role: string | null;
          user: { id: string; name: string; email: string };
        };
      }>
    >(`/branches/${branchId}/memberships`),

  listRestaurantMemberships: (restaurantId: string) =>
    apiRequest<RestaurantMembershipRecord[]>(
      `/restaurants/${restaurantId}/memberships`,
    ),

  createStaffAccount: (
    restaurantId: string,
    payload: {
      name: string;
      email: string;
      password: string;
      phone?: string;
      tenantRole?: TenantRole;
      branchAssignments?: Array<{ branchId: string; role: BranchRole }>;
    },
  ) =>
    apiRequest<RestaurantMembershipRecord>(
      `/restaurants/${restaurantId}/staff`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  upsertBranchMembership: (
    restaurantId: string,
    membershipId: string,
    branchId: string,
    payload: { role: BranchRole; isActive?: boolean },
  ) =>
    apiRequest(
      `/restaurants/${restaurantId}/memberships/${membershipId}/branches/${branchId}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    ),

  deactivateBranchMembership: (
    restaurantId: string,
    membershipId: string,
    branchId: string,
  ) =>
    apiRequest<void>(
      `/restaurants/${restaurantId}/memberships/${membershipId}/branches/${branchId}`,
      {
        method: 'DELETE',
      },
    ),

  removeRestaurantMember: (restaurantId: string, membershipId: string) =>
    apiRequest<void>(
      `/restaurants/${restaurantId}/memberships/${membershipId}`,
      {
        method: 'DELETE',
      },
    ),

  // Billing, GST Tax Rates & Payments
  listBranchTaxRates: (branchId: string) =>
    apiRequest<TaxRate[]>(`/branches/${branchId}/billing/tax-rates`),

  createTaxRate: (
    restaurantId: string,
    payload: {
      name: string;
      ratePercent: number;
      gstType?: GstType;
      hsnSacCode?: string;
      branchId?: string;
      isDefault?: boolean;
    },
  ) =>
    apiRequest<TaxRate>(`/restaurants/${restaurantId}/billing/tax-rates`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createInvoiceFromSession: (
    branchId: string,
    sessionId: string,
    payload: { discountAmount?: number; gstType?: GstType } = {},
  ) =>
    apiRequest<InvoiceRecord>(
      `/branches/${branchId}/invoices/from-session/${sessionId}`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  createInvoiceFromOrder: (
    branchId: string,
    orderId: string,
    payload: { discountAmount?: number; gstType?: GstType } = {},
  ) =>
    apiRequest<InvoiceRecord>(
      `/branches/${branchId}/invoices/from-order/${orderId}`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  getInvoice: (branchId: string, invoiceId: string) =>
    apiRequest<InvoiceRecord>(`/branches/${branchId}/invoices/${invoiceId}`),

  listInvoices: (
    branchId: string,
    params: { tableSessionId?: string; openOnly?: boolean } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.tableSessionId) qs.set('tableSessionId', params.tableSessionId);
    if (params.openOnly !== undefined) qs.set('openOnly', String(params.openOnly));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ items: InvoiceRecord[]; meta: { total: number } }>(
      `/branches/${branchId}/invoices${suffix}`,
    );
  },

  downloadInvoicePdf: async (
    branchId: string,
    invoiceId: string,
    invoiceNumber: string,
  ) => {
    const token = useAuthStore.getState().tokens?.accessToken;
    const response = await fetch(
      `${API_BASE}/branches/${branchId}/invoices/${invoiceId}/pdf`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
    );
    if (!response.ok) {
      throw new Error('Failed to download invoice PDF');
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${invoiceNumber}.pdf`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  },

  createPayment: (
    branchId: string,
    invoiceId: string,
    payload: {
      idempotencyKey: string;
      method: PaymentMethod;
      provider?: PaymentProviderType;
      amount?: number;
      tipAmount?: number;
      confirmImmediately?: boolean;
      referenceNumber?: string;
    },
  ) =>
    apiRequest<{
      isDuplicate: boolean;
      payment: InvoicePaymentRecord;
      invoice: InvoiceRecord;
    }>(`/branches/${branchId}/invoices/${invoiceId}/payments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  confirmManualPayment: (
    branchId: string,
    paymentId: string,
    referenceNumber: string,
  ) =>
    apiRequest<{ payment: InvoicePaymentRecord; invoice: InvoiceRecord }>(
      `/branches/${branchId}/payments/${paymentId}/confirm-manual`,
      {
        method: 'POST',
        body: JSON.stringify({ referenceNumber }),
      },
    ),

  createRefund: (
    branchId: string,
    paymentId: string,
    payload: { idempotencyKey: string; amount?: number; reason: string },
  ) =>
    apiRequest(`/branches/${branchId}/payments/${paymentId}/refunds`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getNotificationPreferences: (branchId: string) =>
    apiRequest<NotificationPreferenceRecord>(
      `/branches/${branchId}/notifications/preferences`,
    ),

  updateNotificationPreferences: (
    branchId: string,
    payload: Partial<
      Pick<
        NotificationPreferenceRecord,
        | 'whatsappEnabled'
        | 'notifyOrderConfirmation'
        | 'notifyOrderAccepted'
        | 'notifyOrderPreparing'
        | 'notifyOrderReady'
        | 'notifyWaiterAlert'
        | 'notifyBill'
        | 'notifyPaymentReceipt'
        | 'notifyFeedbackRequest'
        | 'notifyServiceRecovery'
        | 'marketingEnabled'
        | 'staffAlertWhatsappNumber'
        | 'ownerAlertWhatsappNumber'
      >
    >,
  ) =>
    apiRequest<NotificationPreferenceRecord>(
      `/branches/${branchId}/notifications/preferences`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    ),

  listNotificationLogs: (
    branchId: string,
    params: { status?: NotificationStatus; limit?: number } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{
      items: NotificationLogRecord[];
      meta: { total: number; page: number; limit: number; totalPages: number };
    }>(`/branches/${branchId}/notifications/logs${suffix}`);
  },

  sendPromotionalCampaign: (
    branchId: string,
    payload: { idempotencyKey: string; offerMessage: string },
  ) =>
    apiRequest<CampaignDispatchResult>(
      `/branches/${branchId}/notifications/campaigns`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  // Inventory & Recipes
  getBranchInventoryCatalog: (branchId: string) =>
    apiRequest<{
      categories: InventoryCategoryRecord[];
      items: InventoryItemRecord[];
      suppliers: SupplierRecord[];
      recipes: RecipeRecord[];
      policy: InventoryPolicyRecord;
    }>(`/branches/${branchId}/inventory/catalog`),

  getBranchStock: (branchId: string) =>
    apiRequest<BranchInventoryStockRecord[]>(
      `/branches/${branchId}/inventory/stock`,
    ),

  listStockMovements: (
    branchId: string,
    params: { movementType?: StockMovementType; limit?: number } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.movementType) qs.set('movementType', params.movementType);
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{
      items: StockMovementRecord[];
      meta: { total: number };
    }>(`/branches/${branchId}/inventory/movements${suffix}`);
  },

  listPurchaseOrders: (branchId: string) =>
    apiRequest<PurchaseOrderRecord[]>(
      `/branches/${branchId}/inventory/purchases`,
    ),

  createPurchaseOrder: (
    branchId: string,
    payload: {
      idempotencyKey?: string;
      supplierId?: string;
      invoiceNumber?: string;
      receiveImmediately?: boolean;
      items: Array<{
        inventoryItemId: string;
        quantity: number;
        unit?: InventoryUnit;
        unitCost: number;
      }>;
    },
  ) =>
    apiRequest<PurchaseOrderRecord>(
      `/branches/${branchId}/inventory/purchases`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  adjustBranchStock: (
    branchId: string,
    payload: {
      inventoryItemId: string;
      movementType: 'OPENING_STOCK' | 'MANUAL_ADJUSTMENT' | 'WASTAGE';
      quantity: number;
      unit?: InventoryUnit;
      reason: string;
      allowNegativeOverride?: boolean;
    },
  ) =>
    apiRequest(`/branches/${branchId}/inventory/adjustments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createInventoryCategory: (
    restaurantId: string,
    payload: { name: string; description?: string },
  ) =>
    apiRequest<InventoryCategoryRecord>(
      `/restaurants/${restaurantId}/inventory/categories`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  createInventoryItem: (
    restaurantId: string,
    payload: {
      name: string;
      categoryId?: string;
      sku?: string;
      unit: InventoryUnit;
      defaultReorderLevel?: number;
    },
  ) =>
    apiRequest<InventoryItemRecord>(
      `/restaurants/${restaurantId}/inventory/items`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  createSupplier: (
    restaurantId: string,
    payload: { name: string; contactName?: string; phone?: string },
  ) =>
    apiRequest<SupplierRecord>(
      `/restaurants/${restaurantId}/inventory/suppliers`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  upsertRecipe: (
    restaurantId: string,
    payload: {
      menuItemId: string;
      ingredients: Array<{
        inventoryItemId: string;
        quantityRequired: number;
        unit: InventoryUnit;
      }>;
    },
  ) =>
    apiRequest<RecipeRecord>(
      `/restaurants/${restaurantId}/inventory/recipes`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    ),

  updateInventoryPolicy: (
    restaurantId: string,
    payload: Partial<InventoryPolicyRecord>,
  ) =>
    apiRequest<InventoryPolicyRecord>(
      `/restaurants/${restaurantId}/inventory/policy`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    ),

  // Reports & Excel Exports
  getDashboardReport: (
    baseScopePath: string,
    params: {
      branchId?: string;
      startDate?: string;
      endDate?: string;
      granularity?: ReportGranularity;
      paymentMethod?: PaymentMethod;
      orderStatus?: OrderStatus;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.branchId) qs.set('branchId', params.branchId);
    if (params.startDate) qs.set('startDate', params.startDate);
    if (params.endDate) qs.set('endDate', params.endDate);
    if (params.granularity) qs.set('granularity', params.granularity);
    if (params.paymentMethod) qs.set('paymentMethod', params.paymentMethod);
    if (params.orderStatus) qs.set('orderStatus', params.orderStatus);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<DashboardReportResponse>(
      `${baseScopePath}/reports/dashboard${suffix}`,
    );
  },

  downloadExcelReport: async (
    baseScopePath: string,
    params: {
      branchId?: string;
      startDate?: string;
      endDate?: string;
      granularity?: ReportGranularity;
      paymentMethod?: PaymentMethod;
      orderStatus?: OrderStatus;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.branchId) qs.set('branchId', params.branchId);
    if (params.startDate) qs.set('startDate', params.startDate);
    if (params.endDate) qs.set('endDate', params.endDate);
    if (params.granularity) qs.set('granularity', params.granularity);
    if (params.paymentMethod) qs.set('paymentMethod', params.paymentMethod);
    if (params.orderStatus) qs.set('orderStatus', params.orderStatus);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const token = useAuthStore.getState().tokens?.accessToken;
    const response = await fetch(
      `${API_BASE}${baseScopePath}/reports/export/xlsx${suffix}`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
    );
    if (!response.ok) {
      throw new Error('Failed to download Excel report');
    }
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="([^"]+)"/.exec(disposition);
    const fileName = match?.[1] ?? 'restaurant-report.xlsx';

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  },

  listDailySalesSummaries: (baseScopePath: string) =>
    apiRequest<DailySalesSummaryRecord[]>(
      `${baseScopePath}/reports/daily-summaries`,
    ),

  runBranchDailySummary: (branchId: string, date?: string) =>
    apiRequest<DailySalesSummaryRecord>(
      `/branches/${branchId}/reports/daily-summary/run`,
      {
        method: 'POST',
        body: JSON.stringify(date ? { date } : {}),
      },
    ),

  // Feedback & Google Reviews
  getBranchDetails: (branchId: string) =>
    apiRequest<BranchSummary>(`/branches/${branchId}`),

  updateBranchGoogleReviewUrl: (
    branchId: string,
    googleReviewUrl: string | null,
  ) =>
    apiRequest<BranchSummary>(`/branches/${branchId}`, {
      method: 'PATCH',
      body: JSON.stringify({ googleReviewUrl }),
    }),

  listBranchFeedback: (
    branchId: string,
    params: { recoveryStatus?: ServiceRecoveryStatus } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.recoveryStatus) qs.set('recoveryStatus', params.recoveryStatus);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{
      items: CustomerFeedbackRecord[];
      meta: { total: number };
    }>(`/branches/${branchId}/feedback${suffix}`);
  },

  getBranchFeedbackSummary: (branchId: string) =>
    apiRequest<FeedbackSummaryResponse>(`/branches/${branchId}/feedback/summary`),

  updateFeedbackRecovery: (
    branchId: string,
    feedbackId: string,
    payload: {
      recoveryStatus: 'IN_PROGRESS' | 'RESOLVED';
      recoveryNotes?: string;
    },
  ) =>
    apiRequest<CustomerFeedbackRecord>(
      `/branches/${branchId}/feedback/${feedbackId}/recovery`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    ),

  // Platform Top Admin
  listPlatformRestaurants: (limit = 100) =>
    apiRequest<{
      items: PlatformRestaurantRecord[];
      meta: { total: number; page: number; limit: number; totalPages: number };
    }>(`/platform/restaurants?limit=${limit}`),

  createPlatformRestaurantWithOwner: (payload: {
    ownerName: string;
    ownerEmail: string;
    ownerPassword: string;
    ownerPhone?: string;
    restaurantName: string;
    legalName?: string;
    restaurantSlug?: string;
    gstin?: string;
    upiVpa?: string;
    upiPayeeName?: string;
    branchName?: string;
    branchCode?: string;
    city?: string;
    timezone?: string;
  }) =>
    apiRequest<{
      restaurant: {
        id: string;
        name: string;
        slug: string;
        status: string;
      };
      branch: {
        id: string;
        name: string;
        code: string;
      };
      owner: {
        id: string;
        name: string;
        email: string;
      };
    }>('/platform/restaurants', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePlatformRestaurantStatus: (
    restaurantId: string,
    status: PlatformRestaurantRecord['status'],
  ) =>
    apiRequest<PlatformRestaurantRecord>(
      `/platform/restaurants/${restaurantId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
    ),
};
