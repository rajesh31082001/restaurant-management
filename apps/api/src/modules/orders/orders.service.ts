import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  BranchStatus,
  ConsentChannel,
  ConsentPurpose,
  KitchenTicketStatus,
  NotificationEventType,
  OrderItemStatus,
  OrderStatus,
  OrderType,
  Prisma,
  RestaurantStatus,
  TableSessionStatus,
  TableStatus,
} from '../../generated/prisma/client.js';
import { haversineDistanceMeters } from '../../common/geo/haversine.js';
import { generateOrderTrackingToken } from '../../common/tokens/delivery-token.js';
import type { TenantContext } from '../../common/security/auth-types.js';
import { PrismaService } from '../../database/prisma.service.js';
import { KitchenGateway } from '../../gateways/kitchen.gateway.js';
import { AuditService } from '../audit/audit.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import {
  KITCHEN_TICKET_SELECT,
  type SelectedKitchenTicket,
} from '../kitchen/kitchen.mapper.js';
import { MenuService } from '../menu/menu.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { TablesService } from '../tables/tables.service.js';
import type {
  CreateWaiterCallDto,
  OrderItemSelectionDto,
  PlaceCustomerOrderDto,
  RequestBillDto,
} from './dto/customer-orders.dto.js';
import type {
  AcceptOrderDto,
  AddOrderItemsDto,
  CreateStaffOrderDto,
  ListBranchOrdersQueryDto,
  RejectOrCancelOrderDto,
  TransitionOrderStatusDto,
} from './dto/staff-orders.dto.js';
import {
  assertOrderTransitionAuthorized,
  assertValidOrderTransition,
} from './order-state-machine.js';
import { ORDER_FULL_SELECT, serializeOrder } from './orders.mapper.js';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tablesService: TablesService,
    private readonly menuService: MenuService,
    private readonly auditService: AuditService,
    private readonly kitchenGateway: KitchenGateway,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly inventoryService?: InventoryService,
  ) {}

  // --------------------------------
  // CUSTOMER QR ORDERING
  // --------------------------------

  async placeCustomerOrder(
    qrToken: string,
    dto: PlaceCustomerOrderDto,
    ipAddress?: string,
  ) {
    const normalizedWhatsapp = this.normalizePhone(dto.whatsappNumber);
    const resolvedQr = await this.tablesService.resolveQrToken(qrToken);

    if (!resolvedQr.restaurant.allowOnlineOrders) {
      throw new BadRequestException(
        'Online QR ordering is currently disabled for this restaurant',
      );
    }

    const orderType = dto.orderType ?? OrderType.DINE_IN;
    const trimmedDeliveryAddress = dto.deliveryAddress?.trim() || null;

    if (orderType === OrderType.DELIVERY) {
      if (!resolvedQr.branch.allowDeliveryOrders) {
        throw new BadRequestException(
          'Delivery orders are currently disabled for this branch',
        );
      }
      if (!trimmedDeliveryAddress) {
        throw new BadRequestException(
          'Delivery address is required for delivery orders',
        );
      }
    }

    let distanceMeters: number | null = null;
    if (
      resolvedQr.branch.latitude !== null &&
      resolvedQr.branch.longitude !== null
    ) {
      if (
        dto.customerLatitude === undefined ||
        dto.customerLongitude === undefined
      ) {
        throw new BadRequestException(
          'Location access is required to verify dine-in or delivery eligibility for this branch',
        );
      }

      distanceMeters = Math.round(
        haversineDistanceMeters(
          resolvedQr.branch.latitude,
          resolvedQr.branch.longitude,
          dto.customerLatitude,
          dto.customerLongitude,
        ),
      );

      if (orderType === OrderType.DINE_IN) {
        if (distanceMeters > resolvedQr.branch.dineInMaxDistanceMeters) {
          throw new BadRequestException(
            `You are ${distanceMeters}m away from ${resolvedQr.branch.name} (dine-in limit: ${resolvedQr.branch.dineInMaxDistanceMeters}m). Please place a Delivery order instead.`,
          );
        }
      } else {
        const maxDeliveryMeters = Math.round(
          resolvedQr.branch.deliveryMaxDistanceKm * 1000,
        );
        if (distanceMeters > maxDeliveryMeters) {
          throw new BadRequestException(
            `Your location (${(distanceMeters / 1000).toFixed(1)} km away) is outside this branch's ${resolvedQr.branch.deliveryMaxDistanceKm} km delivery radius.`,
          );
        }
      }
    }

    const restaurantId = resolvedQr.restaurant.id;
    const branchId = resolvedQr.branch.id;

    let tableId: string | null = null;
    let tableSessionId: string | null = null;
    let trackingToken: string | null = null;

    if (orderType === OrderType.DELIVERY) {
      trackingToken = generateOrderTrackingToken();
    } else {
      const sessionCtx = await this.tablesService.startOrJoinQrSession(
        qrToken,
        {
          customerPhone: normalizedWhatsapp,
        },
        ipAddress,
      );
      tableId = sessionCtx.table.id;
      tableSessionId = sessionCtx.session.id;
    }

    return this.persistPublicCustomerOrder({
      restaurantId,
      branchId,
      currency: resolvedQr.restaurant.currency,
      tableId,
      tableSessionId,
      trackingToken,
      orderType,
      deliveryAddress: trimmedDeliveryAddress,
      distanceMeters,
      normalizedWhatsapp,
      dto,
      sourceReason:
        orderType === OrderType.DELIVERY
          ? 'Customer placed delivery order via QR storefront'
          : 'Customer placed order via QR menu',
      ipAddress,
    });
  }

  async resolveDeliveryToken(deliveryToken: string) {
    const cleanToken = deliveryToken.trim();
    if (!cleanToken) {
      throw new NotFoundException('Delivery link is invalid');
    }

    const branch = await this.prisma.branch.findFirst({
      where: { deliveryToken: cleanToken },
      select: {
        id: true,
        name: true,
        code: true,
        addressLine1: true,
        city: true,
        state: true,
        postalCode: true,
        timezone: true,
        googleReviewUrl: true,
        latitude: true,
        longitude: true,
        dineInMaxDistanceMeters: true,
        deliveryMaxDistanceKm: true,
        allowDeliveryOrders: true,
        deliveryToken: true,
        status: true,
        restaurant: {
          select: {
            id: true,
            name: true,
            slug: true,
            logoUrl: true,
            status: true,
            settings: {
              select: {
                currency: true,
                taxInclusivePrices: true,
                allowOnlineOrders: true,
                allowCashPayments: true,
              },
            },
          },
        },
      },
    });

    if (
      !branch ||
      branch.status !== BranchStatus.ACTIVE ||
      branch.restaurant.status === RestaurantStatus.SUSPENDED ||
      branch.restaurant.status === RestaurantStatus.CANCELLED
    ) {
      throw new NotFoundException('Delivery link is invalid or inactive');
    }

    const applicableTaxRate = await this.prisma.taxRate.findFirst({
      where: {
        restaurantId: branch.restaurant.id,
        isActive: true,
        OR: [{ branchId: branch.id }, { branchId: null }],
      },
      orderBy: [{ branchId: 'asc' }, { isDefault: 'desc' }, { createdAt: 'asc' }],
      select: {
        name: true,
        ratePercent: true,
        gstType: true,
      },
    });

    return {
      deliveryToken: branch.deliveryToken!,
      restaurant: {
        id: branch.restaurant.id,
        name: branch.restaurant.name,
        slug: branch.restaurant.slug,
        logoUrl: branch.restaurant.logoUrl,
        currency: branch.restaurant.settings?.currency ?? 'INR',
        taxInclusivePrices: branch.restaurant.settings?.taxInclusivePrices ?? false,
        allowOnlineOrders: branch.restaurant.settings?.allowOnlineOrders ?? true,
        allowCashPayments: branch.restaurant.settings?.allowCashPayments ?? true,
      },
      branch: {
        id: branch.id,
        name: branch.name,
        code: branch.code,
        addressLine1: branch.addressLine1,
        city: branch.city,
        state: branch.state,
        postalCode: branch.postalCode,
        timezone: branch.timezone,
        googleReviewUrl: branch.googleReviewUrl,
        latitude: branch.latitude !== null ? Number(branch.latitude) : null,
        longitude: branch.longitude !== null ? Number(branch.longitude) : null,
        dineInMaxDistanceMeters: branch.dineInMaxDistanceMeters,
        deliveryMaxDistanceKm: Number(branch.deliveryMaxDistanceKm),
        allowDeliveryOrders: branch.allowDeliveryOrders,
      },
      taxSummary: {
        name: applicableTaxRate?.name ?? 'Tax Exempt (0%)',
        ratePercent: applicableTaxRate
          ? Number(applicableTaxRate.ratePercent)
          : 0,
        gstType: applicableTaxRate?.gstType ?? 'EXEMPT',
        taxInclusivePrices: branch.restaurant.settings?.taxInclusivePrices ?? false,
      },
    };
  }

  async placeDeliveryOrder(
    deliveryToken: string,
    dto: PlaceCustomerOrderDto,
    ipAddress?: string,
  ) {
    const normalizedWhatsapp = this.normalizePhone(dto.whatsappNumber);
    const resolved = await this.resolveDeliveryToken(deliveryToken);

    if (!resolved.restaurant.allowOnlineOrders) {
      throw new BadRequestException(
        'Online ordering is currently disabled for this restaurant',
      );
    }
    if (!resolved.branch.allowDeliveryOrders) {
      throw new BadRequestException(
        'Delivery orders are currently disabled for this branch',
      );
    }

    const trimmedDeliveryAddress = dto.deliveryAddress?.trim() || null;
    if (!trimmedDeliveryAddress) {
      throw new BadRequestException(
        'Delivery address is required for delivery orders',
      );
    }

    let distanceMeters: number | null = null;
    if (resolved.branch.latitude !== null && resolved.branch.longitude !== null) {
      if (
        dto.customerLatitude === undefined ||
        dto.customerLongitude === undefined
      ) {
        throw new BadRequestException(
          'Location access is required to verify delivery eligibility for this branch',
        );
      }

      distanceMeters = Math.round(
        haversineDistanceMeters(
          resolved.branch.latitude,
          resolved.branch.longitude,
          dto.customerLatitude,
          dto.customerLongitude,
        ),
      );

      const maxDeliveryMeters = Math.round(
        resolved.branch.deliveryMaxDistanceKm * 1000,
      );
      if (distanceMeters > maxDeliveryMeters) {
        throw new BadRequestException(
          `Your location (${(distanceMeters / 1000).toFixed(1)} km away) is outside this branch's ${resolved.branch.deliveryMaxDistanceKm} km delivery radius.`,
        );
      }
    }

    return this.persistPublicCustomerOrder({
      restaurantId: resolved.restaurant.id,
      branchId: resolved.branch.id,
      currency: resolved.restaurant.currency,
      tableId: null,
      tableSessionId: null,
      trackingToken: generateOrderTrackingToken(),
      orderType: OrderType.DELIVERY,
      deliveryAddress: trimmedDeliveryAddress,
      distanceMeters,
      normalizedWhatsapp,
      dto,
      sourceReason: 'Customer placed delivery order via public delivery link',
      ipAddress,
    });
  }

  async getDeliveryOrders(deliveryToken: string, trackingTokens: string[]) {
    const resolved = await this.resolveDeliveryToken(deliveryToken);
    const cleanTokens = Array.from(
      new Set(trackingTokens.map((t) => t.trim()).filter(Boolean)),
    ).slice(0, 25);

    if (cleanTokens.length === 0) {
      return {
        ...resolved,
        orders: [],
      };
    }

    const orders = await this.prisma.order.findMany({
      where: {
        restaurantId: resolved.restaurant.id,
        branchId: resolved.branch.id,
        trackingToken: { in: cleanTokens },
      },
      orderBy: { placedAt: 'desc' },
      select: ORDER_FULL_SELECT,
    });

    return {
      ...resolved,
      orders: orders.map((o) => serializeOrder(o)),
    };
  }

  private async persistPublicCustomerOrder(params: {
    restaurantId: string;
    branchId: string;
    currency: string;
    tableId: string | null;
    tableSessionId: string | null;
    trackingToken: string | null;
    orderType: OrderType;
    deliveryAddress: string | null;
    distanceMeters: number | null;
    normalizedWhatsapp: string;
    dto: PlaceCustomerOrderDto;
    sourceReason: string;
    ipAddress?: string;
  }) {
    const {
      restaurantId,
      branchId,
      currency,
      tableId,
      tableSessionId,
      trackingToken,
      orderType,
      deliveryAddress,
      distanceMeters,
      normalizedWhatsapp,
      dto,
      sourceReason,
      ipAddress,
    } = params;

    const existingOrder = await this.prisma.order.findUnique({
      where: {
        branchId_idempotencyKey: {
          branchId,
          idempotencyKey: dto.idempotencyKey.trim(),
        },
      },
      select: {
        ...ORDER_FULL_SELECT,
        trackingToken: true,
      },
    });

    if (existingOrder) {
      return {
        isDuplicate: true,
        ...(existingOrder.trackingToken
          ? { trackingToken: existingOrder.trackingToken }
          : {}),
        order: serializeOrder(existingOrder),
      };
    }

    const { subtotalAmount, computedItems } = await this.computeOrderLines(
      restaurantId,
      branchId,
      dto.items,
    );

    const discountAmount = new Prisma.Decimal(0);
    const taxAmount = new Prisma.Decimal(0);
    const totalAmount = subtotalAmount.sub(discountAmount).add(taxAmount);
    const now = new Date();

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const customer = await tx.customer.upsert({
          where: {
            restaurantId_phone: {
              restaurantId,
              phone: normalizedWhatsapp,
            },
          },
          create: {
            restaurantId,
            name: dto.customerName?.trim() || null,
            phone: normalizedWhatsapp,
            whatsappNumber: normalizedWhatsapp,
          },
          update: {
            ...(dto.customerName !== undefined
              ? { name: dto.customerName.trim() }
              : {}),
            whatsappNumber: normalizedWhatsapp,
          },
          select: { id: true },
        });

        await this.upsertConsentTx(
          tx,
          restaurantId,
          customer.id,
          ConsentPurpose.ORDER_UPDATES,
          dto.whatsappOrderUpdatesConsent,
          now,
        );
        await this.upsertConsentTx(
          tx,
          restaurantId,
          customer.id,
          ConsentPurpose.RECEIPTS,
          dto.whatsappOrderUpdatesConsent,
          now,
        );
        if (dto.whatsappMarketingConsent !== undefined) {
          await this.upsertConsentTx(
            tx,
            restaurantId,
            customer.id,
            ConsentPurpose.MARKETING,
            dto.whatsappMarketingConsent,
            now,
          );
        }

        const orderNumber = this.generateOrderNumber(now);

        const order = await tx.order.create({
          data: {
            restaurantId,
            branchId,
            tableId,
            tableSessionId,
            trackingToken,
            customerId: customer.id,
            orderNumber,
            idempotencyKey: dto.idempotencyKey.trim(),
            orderType,
            status: OrderStatus.PLACED,
            deliveryAddress:
              orderType === OrderType.DELIVERY ? deliveryAddress : null,
            customerLatitude: dto.customerLatitude ?? null,
            customerLongitude: dto.customerLongitude ?? null,
            distanceMeters,
            subtotalAmount,
            discountAmount,
            taxAmount,
            totalAmount,
            currency,
            specialInstructions: dto.specialInstructions?.trim() || null,
            customerWhatsapp: normalizedWhatsapp,
            placedAt: now,
          },
          select: { id: true },
        });

        await this.createOrderLinesTx(tx, restaurantId, order.id, computedItems);

        await tx.orderStatusHistory.create({
          data: {
            restaurantId,
            orderId: order.id,
            fromStatus: null,
            toStatus: OrderStatus.PLACED,
            reason: sourceReason,
          },
        });

        await this.auditService.record(
          {
            restaurantId,
            branchId,
            action: 'CUSTOMER_ORDER_PLACED',
            entityType: 'Order',
            entityId: order.id,
            metadata: {
              orderNumber,
              orderType,
              tableId,
              tableSessionId,
              totalAmount: totalAmount.toFixed(2),
            },
            ipAddress,
          },
          tx,
        );

        return tx.order.findUniqueOrThrow({
          where: { id: order.id },
          select: ORDER_FULL_SELECT,
        });
      });

      const serialized = serializeOrder(created);
      this.kitchenGateway.emitOrderCreated(serialized);
      void this.notificationsService?.triggerOrderEvent({
        restaurantId: serialized.restaurantId,
        branchId: serialized.branchId,
        orderId: serialized.id,
        orderNumber: serialized.orderNumber,
        tableNumber: serialized.table?.tableNumber ?? 'DELIVERY',
        customerId: serialized.customerId,
        customerWhatsapp: serialized.customerWhatsapp,
        eventType: NotificationEventType.ORDER_CONFIRMATION,
      });

      return {
        isDuplicate: false,
        ...(trackingToken ? { trackingToken } : {}),
        order: serialized,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const concurrent = await this.prisma.order.findUnique({
          where: {
            branchId_idempotencyKey: {
              branchId,
              idempotencyKey: dto.idempotencyKey.trim(),
            },
          },
          select: {
            ...ORDER_FULL_SELECT,
            trackingToken: true,
          },
        });
        if (concurrent) {
          return {
            isDuplicate: true,
            ...(concurrent.trackingToken
              ? { trackingToken: concurrent.trackingToken }
              : {}),
            order: serializeOrder(concurrent),
          };
        }
      }
      throw error;
    }
  }

  async getCustomerSessionOrders(
    qrToken: string,
    trackingTokens: string[] = [],
  ) {
    const resolved = await this.tablesService.resolveQrToken(qrToken);
    const cleanTokens = Array.from(
      new Set(trackingTokens.map((t) => t.trim()).filter(Boolean)),
    ).slice(0, 25);

    const orFilters: Prisma.OrderWhereInput[] = [];
    if (resolved.activeSession) {
      orFilters.push({ tableSessionId: resolved.activeSession.id });
    }
    if (cleanTokens.length > 0) {
      orFilters.push({ trackingToken: { in: cleanTokens } });
    }

    if (orFilters.length === 0) {
      return {
        ...resolved,
        orders: [],
      };
    }

    const orders = await this.prisma.order.findMany({
      where: {
        restaurantId: resolved.restaurant.id,
        branchId: resolved.branch.id,
        OR: orFilters,
      },
      orderBy: { placedAt: 'desc' },
      select: ORDER_FULL_SELECT,
    });

    return {
      ...resolved,
      orders: orders.map((order) => serializeOrder(order)),
    };
  }

  async createWaiterCall(
    qrToken: string,
    dto: CreateWaiterCallDto,
    ipAddress?: string,
  ) {
    const sessionCtx = await this.tablesService.startOrJoinQrSession(
      qrToken,
      {},
      ipAddress,
    );

    const waiterCall = await this.prisma.$transaction(async (tx) => {
      const createdCall = await tx.waiterCall.create({
        data: {
          restaurantId: sessionCtx.restaurant.id,
          branchId: sessionCtx.branch.id,
          tableId: sessionCtx.table.id,
          tableSessionId: sessionCtx.session.id,
          reason: dto.reason?.trim() || 'Assistance requested',
        },
        select: {
          id: true,
          branchId: true,
          tableId: true,
          tableSessionId: true,
          reason: true,
          status: true,
          createdAt: true,
          table: {
            select: { id: true, tableNumber: true, label: true },
          },
        },
      });

      await this.auditService.record(
        {
          restaurantId: sessionCtx.restaurant.id,
          branchId: sessionCtx.branch.id,
          action: 'WAITER_CALL_CREATED',
          entityType: 'WaiterCall',
          entityId: createdCall.id,
          metadata: {
            tableId: sessionCtx.table.id,
            tableNumber: sessionCtx.table.tableNumber,
          },
          ipAddress,
        },
        tx,
      );

      return createdCall;
    });

    this.kitchenGateway.emitWaiterCallEvent('waiter_call.created', waiterCall);
    void this.notificationsService?.triggerWaiterAlert({
      restaurantId: sessionCtx.restaurant.id,
      branchId: sessionCtx.branch.id,
      waiterCallId: waiterCall.id,
      tableNumber: waiterCall.table.tableNumber,
      reason: waiterCall.reason ?? 'Assistance requested',
    });
    return waiterCall;
  }

  async requestBill(
    qrToken: string,
    dto: RequestBillDto,
    ipAddress?: string,
  ) {
    const resolved = await this.tablesService.resolveQrToken(qrToken);
    if (!resolved.activeSession) {
      throw new BadRequestException(
        'No active dining session found for this table',
      );
    }
    const activeSessionId = resolved.activeSession.id;

    const updated = await this.prisma.$transaction(async (tx) => {
      const session = await tx.tableSession.update({
        where: { id: activeSessionId },
        data: {
          status: TableSessionStatus.BILL_REQUESTED,
          ...(dto.notes ? { notes: dto.notes.trim() } : {}),
        },
        select: {
          id: true,
          branchId: true,
          tableId: true,
          status: true,
          openedAt: true,
          notes: true,
        },
      });

      await this.auditService.record(
        {
          restaurantId: resolved.restaurant.id,
          branchId: resolved.branch.id,
          action: 'CUSTOMER_BILL_REQUESTED',
          entityType: 'TableSession',
          entityId: activeSessionId,
          metadata: {
            tableId: resolved.table.id,
            tableNumber: resolved.table.tableNumber,
          },
          ipAddress,
        },
        tx,
      );

      return session;
    });

    this.kitchenGateway.emitTableSessionUpdated(updated);
    return updated;
  }

  // --------------------------------
  // STAFF & KITCHEN ORDER MANAGEMENT
  // --------------------------------

  async listBranchOrders(
    tenant: TenantContext,
    query: ListBranchOrdersQueryDto,
  ) {
    const branchId = this.requireBranchId(tenant);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.OrderWhereInput = {
      restaurantId: tenant.restaurantId,
      branchId,
      ...(query.status
        ? { status: query.status }
        : query.activeOnly
          ? {
              status: {
                in: [
                  OrderStatus.PLACED,
                  OrderStatus.ACCEPTED,
                  OrderStatus.PREPARING,
                  OrderStatus.READY,
                  OrderStatus.SERVED,
                ],
              },
            }
          : {}),
      ...(query.orderType ? { orderType: query.orderType } : {}),
      ...(query.tableId ? { tableId: query.tableId } : {}),
      ...(query.tableSessionId ? { tableSessionId: query.tableSessionId } : {}),
      ...(query.from || query.to
        ? {
            placedAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        skip,
        take: limit,
        orderBy: { placedAt: 'desc' },
        select: ORDER_FULL_SELECT,
      }),
      this.prisma.order.count({ where }),
    ]);

    return {
      items: items.map((order) => serializeOrder(order)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getBranchOrder(tenant: TenantContext, orderId: string) {
    const branchId = this.requireBranchId(tenant);
    const order = await this.prisma.order.findFirst({
      where: {
        id: orderId,
        branchId,
        restaurantId: tenant.restaurantId,
      },
      select: ORDER_FULL_SELECT,
    });

    if (!order) {
      throw new NotFoundException('Order not found in this branch');
    }

    return serializeOrder(order);
  }

  async createStaffOrder(
    tenant: TenantContext,
    actorUserId: string,
    dto: CreateStaffOrderDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    const restaurantId = tenant.restaurantId;

    const existingDuplicate = await this.prisma.order.findUnique({
      where: {
        branchId_idempotencyKey: {
          branchId,
          idempotencyKey: dto.idempotencyKey.trim(),
        },
      },
      select: ORDER_FULL_SELECT,
    });
    if (existingDuplicate) {
      return {
        isDuplicate: true,
        order: serializeOrder(existingDuplicate),
      };
    }

    const table = await this.prisma.restaurantTable.findFirst({
      where: { id: dto.tableId, branchId, restaurantId },
      select: {
        id: true,
        isActive: true,
        status: true,
        branch: {
          select: {
            restaurant: {
              select: {
                settings: { select: { currency: true } },
              },
            },
          },
        },
        sessions: {
          where: {
            status: {
              in: [TableSessionStatus.OPEN, TableSessionStatus.BILL_REQUESTED],
            },
          },
          take: 1,
          select: { id: true },
        },
      },
    });

    if (!table) {
      throw new NotFoundException('Table not found in this branch');
    }
    if (!table.isActive || table.status === TableStatus.OUT_OF_SERVICE) {
      throw new BadRequestException(
        'Cannot create an order for an inactive or out-of-service table',
      );
    }

    const normalizedWhatsapp = dto.customerWhatsapp
      ? this.normalizePhone(dto.customerWhatsapp)
      : null;

    const { subtotalAmount, computedItems } = await this.computeOrderLines(
      restaurantId,
      branchId,
      dto.items,
    );
    const discountAmount = new Prisma.Decimal(0);
    const taxAmount = new Prisma.Decimal(0);
    const totalAmount = subtotalAmount.sub(discountAmount).add(taxAmount);
    const currency = table.branch.restaurant.settings?.currency ?? 'INR';
    const now = new Date();

    const created = await this.prisma.$transaction(async (tx) => {
      let tableSessionId = table.sessions[0]?.id ?? null;
      let openedSession: { id: string; branchId: string } | null = null;

      if (!tableSessionId) {
        const session = await tx.tableSession.create({
          data: {
            restaurantId,
            branchId,
            tableId: table.id,
            status: TableSessionStatus.OPEN,
            customerPhone: normalizedWhatsapp,
            openedByUserId: actorUserId,
            assignedWaiterId: actorUserId,
          },
          select: { id: true, branchId: true },
        });
        tableSessionId = session.id;
        openedSession = session;

        await tx.restaurantTable.update({
          where: { id: table.id },
          data: { status: TableStatus.OCCUPIED },
        });
      }

      let customerId: string | null = null;
      if (normalizedWhatsapp) {
        const customer = await tx.customer.upsert({
          where: {
            restaurantId_phone: {
              restaurantId,
              phone: normalizedWhatsapp,
            },
          },
          create: {
            restaurantId,
            name: dto.customerName?.trim() || null,
            phone: normalizedWhatsapp,
            whatsappNumber: normalizedWhatsapp,
          },
          update: {
            ...(dto.customerName !== undefined
              ? { name: dto.customerName.trim() }
              : {}),
            whatsappNumber: normalizedWhatsapp,
          },
          select: { id: true },
        });
        customerId = customer.id;
      }

      const orderNumber = this.generateOrderNumber(now);
      const order = await tx.order.create({
        data: {
          restaurantId,
          branchId,
          tableId: table.id,
          tableSessionId,
          customerId,
          orderNumber,
          idempotencyKey: dto.idempotencyKey.trim(),
          status: OrderStatus.PLACED,
          subtotalAmount,
          discountAmount,
          taxAmount,
          totalAmount,
          currency,
          specialInstructions: dto.specialInstructions?.trim() || null,
          customerWhatsapp: normalizedWhatsapp,
          placedAt: now,
        },
        select: { id: true },
      });

      await this.createOrderLinesTx(tx, restaurantId, order.id, computedItems);

      await tx.orderStatusHistory.create({
        data: {
          restaurantId,
          orderId: order.id,
          fromStatus: null,
          toStatus: OrderStatus.PLACED,
          changedByUserId: actorUserId,
          reason: 'Order created by branch staff',
        },
      });

      await this.auditService.record(
        {
          restaurantId,
          branchId,
          actorUserId,
          action: 'STAFF_ORDER_PLACED',
          entityType: 'Order',
          entityId: order.id,
          metadata: {
            orderNumber,
            tableId: table.id,
            tableSessionId,
            totalAmount: totalAmount.toFixed(2),
          },
          ipAddress,
        },
        tx,
      );

      const fullOrder = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
        select: ORDER_FULL_SELECT,
      });

      return { fullOrder, openedSession };
    });

    const serialized = serializeOrder(created.fullOrder);
    if (created.openedSession) {
      this.kitchenGateway.emitTableSessionUpdated(created.openedSession);
    }
    this.kitchenGateway.emitOrderCreated(serialized);

    return {
      isDuplicate: false,
      order: serialized,
    };
  }

  async addItemsToOrder(
    tenant: TenantContext,
    orderId: string,
    actorUserId: string,
    dto: AddOrderItemsDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    const restaurantId = tenant.restaurantId;

    const existingCheck = await this.prisma.order.findFirst({
      where: { id: orderId, branchId, restaurantId },
      select: { id: true, status: true },
    });
    if (!existingCheck) {
      throw new NotFoundException('Order not found in this branch');
    }
    if (
      existingCheck.status === OrderStatus.COMPLETED ||
      existingCheck.status === OrderStatus.CANCELLED ||
      existingCheck.status === OrderStatus.REJECTED
    ) {
      throw new BadRequestException(
        `Cannot add items to an order in ${existingCheck.status} status`,
      );
    }

    const { subtotalAmount: addedSubtotal, computedItems } =
      await this.computeOrderLines(restaurantId, branchId, dto.items);
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.order.findFirst({
        where: { id: orderId, branchId, restaurantId },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          subtotalAmount: true,
          discountAmount: true,
          taxAmount: true,
          kitchenTickets: {
            orderBy: { createdAt: 'desc' },
            select: { id: true, status: true, stationId: true },
          },
        },
      });

      if (!existing) {
        throw new NotFoundException('Order not found in this branch');
      }
      if (
        existing.status === OrderStatus.COMPLETED ||
        existing.status === OrderStatus.CANCELLED ||
        existing.status === OrderStatus.REJECTED
      ) {
        throw new BadRequestException(
          `Cannot add items to an order in ${existing.status} status`,
        );
      }

      const createdItemIds = await this.createOrderLinesTx(
        tx,
        restaurantId,
        existing.id,
        computedItems,
      );

      const inventoryMutation =
        this.inventoryService && existing.status !== OrderStatus.PLACED
          ? await this.inventoryService.deductForOrderTx(tx, {
              restaurantId,
              branchId,
              orderId: existing.id,
              orderNumber: existing.orderNumber,
              actorUserId,
              lines: computedItems.map((c) => ({
                menuItemId: c.menuItemId,
                variantId: c.variantId,
                quantity: c.quantity,
              })),
              reason: `Stock deducted for items added to order ${existing.orderNumber}`,
            })
          : null;

      const nextSubtotal = existing.subtotalAmount.add(addedSubtotal);
      const nextTotal = nextSubtotal
        .sub(existing.discountAmount)
        .add(existing.taxAmount);

      await tx.order.update({
        where: { id: existing.id },
        data: {
          subtotalAmount: nextSubtotal,
          totalAmount: nextTotal,
        },
      });

      let ticketEventName:
        | 'kitchen.ticket.created'
        | 'kitchen.ticket.updated'
        | null = null;
      let affectedTicket: SelectedKitchenTicket | null = null;

      const openTicket = existing.kitchenTickets.find(
        (t) =>
          t.status === KitchenTicketStatus.PENDING ||
          t.status === KitchenTicketStatus.PREPARING,
      );

      if (openTicket) {
        await tx.kitchenTicketItem.createMany({
          data: createdItemIds.map((orderItemId) => ({
            restaurantId,
            ticketId: openTicket.id,
            orderItemId,
            status: OrderItemStatus.PLACED,
          })),
        });
        affectedTicket = await tx.kitchenTicket.findUniqueOrThrow({
          where: { id: openTicket.id },
          select: KITCHEN_TICKET_SELECT,
        });
        ticketEventName = 'kitchen.ticket.updated';
      } else if (existing.kitchenTickets.length > 0) {
        let stationId = dto.stationId ?? null;
        if (stationId) {
          const station = await tx.kitchenStation.findFirst({
            where: { id: stationId, branchId, restaurantId, isActive: true },
            select: { id: true },
          });
          if (!station) {
            throw new NotFoundException(
              'Active kitchen station not found in this branch',
            );
          }
        } else {
          stationId =
            existing.kitchenTickets[0]?.stationId ??
            (
              await tx.kitchenStation.findFirst({
                where: { branchId, restaurantId, isDefault: true, isActive: true },
                select: { id: true },
              })
            )?.id ??
            null;
        }

        const suppTicket = await tx.kitchenTicket.create({
          data: {
            restaurantId,
            branchId,
            orderId: existing.id,
            stationId,
            ticketNumber: this.generateTicketNumber(now),
            status: KitchenTicketStatus.PENDING,
            acceptedAt: now,
          },
          select: { id: true },
        });
        await tx.kitchenTicketItem.createMany({
          data: createdItemIds.map((orderItemId) => ({
            restaurantId,
            ticketId: suppTicket.id,
            orderItemId,
            status: OrderItemStatus.PLACED,
          })),
        });
        affectedTicket = await tx.kitchenTicket.findUniqueOrThrow({
          where: { id: suppTicket.id },
          select: KITCHEN_TICKET_SELECT,
        });
        ticketEventName = 'kitchen.ticket.created';
      }

      const addedQty = computedItems.reduce((acc, i) => acc + i.quantity, 0);
      await tx.orderStatusHistory.create({
        data: {
          restaurantId,
          orderId: existing.id,
          fromStatus: existing.status,
          toStatus: existing.status,
          changedByUserId: actorUserId,
          reason:
            dto.notes?.trim() ||
            `Staff added ${addedQty} item(s) to existing order`,
        },
      });

      await this.auditService.record(
        {
          restaurantId,
          branchId,
          actorUserId,
          action: 'ORDER_ITEMS_ADDED',
          entityType: 'Order',
          entityId: existing.id,
          metadata: {
            addedItemsCount: createdItemIds.length,
            addedSubtotal: addedSubtotal.toFixed(2),
            newTotalAmount: nextTotal.toFixed(2),
            ticketId: affectedTicket?.id ?? null,
          },
          ipAddress,
        },
        tx,
      );

      const updatedOrder = await tx.order.findUniqueOrThrow({
        where: { id: existing.id },
        select: ORDER_FULL_SELECT,
      });

      return { updatedOrder, ticketEventName, affectedTicket, inventoryMutation };
    });

    const serialized = serializeOrder(result.updatedOrder);
    this.kitchenGateway.emitOrderUpdated(serialized);
    if (result.ticketEventName && result.affectedTicket) {
      this.kitchenGateway.emitTicketEvent(
        result.ticketEventName,
        result.affectedTicket,
      );
    }
    if (result.inventoryMutation?.alerts.length) {
      void this.inventoryService?.dispatchLowStockNotifications(
        result.inventoryMutation.alerts,
      );
    }

    return serialized;
  }

  async acceptOrder(
    tenant: TenantContext,
    orderId: string,
    actorUserId: string,
    dto: AcceptOrderDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    assertOrderTransitionAuthorized(OrderStatus.ACCEPTED, tenant.permissions);

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.order.findFirst({
        where: {
          id: orderId,
          branchId,
          restaurantId: tenant.restaurantId,
        },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          items: {
            select: {
              id: true,
              menuItemId: true,
              variantId: true,
              quantity: true,
            },
          },
        },
      });
      if (!existing) {
        throw new NotFoundException('Order not found in this branch');
      }

      assertValidOrderTransition(existing.status, OrderStatus.ACCEPTED);

      const inventoryMutation = this.inventoryService
        ? await this.inventoryService.deductForOrderTx(tx, {
            restaurantId: tenant.restaurantId,
            branchId,
            orderId: existing.id,
            orderNumber: existing.orderNumber,
            actorUserId,
            lines: existing.items.map((item) => ({
              menuItemId: item.menuItemId,
              variantId: item.variantId,
              quantity: item.quantity,
            })),
          })
        : null;

      let stationId = dto.stationId ?? null;
      if (stationId) {
        const station = await tx.kitchenStation.findFirst({
          where: {
            id: stationId,
            branchId,
            restaurantId: tenant.restaurantId,
            isActive: true,
          },
          select: { id: true },
        });
        if (!station) {
          throw new NotFoundException(
            'Active kitchen station not found in this branch',
          );
        }
      } else {
        const defaultStation = await tx.kitchenStation.findFirst({
          where: {
            branchId,
            restaurantId: tenant.restaurantId,
            isDefault: true,
            isActive: true,
          },
          select: { id: true },
        });
        stationId = defaultStation?.id ?? null;
      }

      const now = new Date();
      await tx.order.update({
        where: { id: existing.id },
        data: {
          status: OrderStatus.ACCEPTED,
          acceptedAt: now,
        },
      });

      await tx.orderStatusHistory.create({
        data: {
          restaurantId: tenant.restaurantId,
          orderId: existing.id,
          fromStatus: existing.status,
          toStatus: OrderStatus.ACCEPTED,
          changedByUserId: actorUserId,
          reason: 'Accepted by branch/kitchen staff',
        },
      });

      const createdTicket = await tx.kitchenTicket.create({
        data: {
          restaurantId: tenant.restaurantId,
          branchId,
          orderId: existing.id,
          stationId,
          ticketNumber: this.generateTicketNumber(now),
          status: KitchenTicketStatus.PENDING,
          estimatedPrepMinutes: dto.estimatedPrepMinutes ?? null,
          acceptedAt: now,
        },
        select: { id: true, ticketNumber: true },
      });

      if (existing.items.length > 0) {
        await tx.kitchenTicketItem.createMany({
          data: existing.items.map((item) => ({
            restaurantId: tenant.restaurantId,
            ticketId: createdTicket.id,
            orderItemId: item.id,
            status: OrderItemStatus.PLACED,
          })),
        });
      }

      const ticket = await tx.kitchenTicket.findUniqueOrThrow({
        where: { id: createdTicket.id },
        select: KITCHEN_TICKET_SELECT,
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'ORDER_ACCEPTED',
          entityType: 'Order',
          entityId: existing.id,
          metadata: {
            ticketId: ticket.id,
            ticketNumber: ticket.ticketNumber,
            stationId,
          },
          ipAddress,
        },
        tx,
      );

      const updatedOrder = await tx.order.findUniqueOrThrow({
        where: { id: existing.id },
        select: ORDER_FULL_SELECT,
      });

      return { updatedOrder, ticket, inventoryMutation };
    });

    const serializedOrder = serializeOrder(result.updatedOrder);
    this.kitchenGateway.emitOrderUpdated(serializedOrder);
    this.kitchenGateway.emitTicketEvent('kitchen.ticket.created', result.ticket);
    if (result.inventoryMutation?.alerts.length) {
      void this.inventoryService?.dispatchLowStockNotifications(
        result.inventoryMutation.alerts,
      );
    }
    void this.notificationsService?.triggerOrderEvent({
      restaurantId: serializedOrder.restaurantId,
      branchId: serializedOrder.branchId,
      orderId: serializedOrder.id,
      orderNumber: serializedOrder.orderNumber,
      tableNumber: serializedOrder.table?.tableNumber ?? 'DELIVERY',
      customerId: serializedOrder.customerId,
      customerWhatsapp: serializedOrder.customerWhatsapp,
      eventType: NotificationEventType.ORDER_ACCEPTED,
      readyInMinutes: dto.estimatedPrepMinutes ?? 20,
    });

    return {
      order: serializedOrder,
      kitchenTicket: result.ticket,
    };
  }

  async rejectOrder(
    tenant: TenantContext,
    orderId: string,
    actorUserId: string,
    dto: RejectOrCancelOrderDto,
    ipAddress?: string,
  ) {
    return this.terminateOrder(
      tenant,
      orderId,
      actorUserId,
      OrderStatus.REJECTED,
      dto.reason,
      ipAddress,
    );
  }

  async cancelOrder(
    tenant: TenantContext,
    orderId: string,
    actorUserId: string,
    dto: RejectOrCancelOrderDto,
    ipAddress?: string,
  ) {
    return this.terminateOrder(
      tenant,
      orderId,
      actorUserId,
      OrderStatus.CANCELLED,
      dto.reason,
      ipAddress,
    );
  }

  async transitionOrderStatus(
    tenant: TenantContext,
    orderId: string,
    actorUserId: string,
    dto: TransitionOrderStatusDto,
    ipAddress?: string,
  ) {
    if (
      dto.status === OrderStatus.REJECTED ||
      dto.status === OrderStatus.CANCELLED
    ) {
      if (!dto.reason?.trim()) {
        throw new BadRequestException(
          'A cancellation or rejection reason is required',
        );
      }
      return this.terminateOrder(
        tenant,
        orderId,
        actorUserId,
        dto.status,
        dto.reason,
        ipAddress,
      );
    }

    const branchId = this.requireBranchId(tenant);
    assertOrderTransitionAuthorized(dto.status, tenant.permissions);

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.order.findFirst({
        where: {
          id: orderId,
          branchId,
          restaurantId: tenant.restaurantId,
        },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          items: {
            select: {
              menuItemId: true,
              variantId: true,
              quantity: true,
            },
          },
        },
      });
      if (!existing) {
        throw new NotFoundException('Order not found in this branch');
      }

      assertValidOrderTransition(existing.status, dto.status);

      const inventoryMutation =
        this.inventoryService &&
        existing.status === OrderStatus.PLACED &&
        dto.status === OrderStatus.ACCEPTED
          ? await this.inventoryService.deductForOrderTx(tx, {
              restaurantId: tenant.restaurantId,
              branchId,
              orderId: existing.id,
              orderNumber: existing.orderNumber,
              actorUserId,
              lines: existing.items,
            })
          : null;

      const now = new Date();
      const timestampPatch: Prisma.OrderUpdateInput = {
        status: dto.status,
        ...(dto.status === OrderStatus.ACCEPTED ? { acceptedAt: now } : {}),
        ...(dto.status === OrderStatus.PREPARING ? { preparingAt: now } : {}),
        ...(dto.status === OrderStatus.READY ? { readyAt: now } : {}),
        ...(dto.status === OrderStatus.SERVED ? { servedAt: now } : {}),
        ...(dto.status === OrderStatus.COMPLETED ? { completedAt: now } : {}),
      };

      await tx.order.update({
        where: { id: existing.id },
        data: timestampPatch,
      });

      const syncedTickets = await this.syncKitchenTicketsForOrderTx(
        tx,
        tenant.restaurantId,
        existing.id,
        dto.status,
        now,
      );

      await tx.orderStatusHistory.create({
        data: {
          restaurantId: tenant.restaurantId,
          orderId: existing.id,
          fromStatus: existing.status,
          toStatus: dto.status,
          changedByUserId: actorUserId,
          reason: dto.reason?.trim() || `Status updated to ${dto.status}`,
        },
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'ORDER_STATUS_UPDATED',
          entityType: 'Order',
          entityId: existing.id,
          metadata: { fromStatus: existing.status, toStatus: dto.status },
          ipAddress,
        },
        tx,
      );

      const updatedOrder = await tx.order.findUniqueOrThrow({
        where: { id: existing.id },
        select: ORDER_FULL_SELECT,
      });

      return { updatedOrder, syncedTickets, inventoryMutation };
    });

    const serialized = serializeOrder(result.updatedOrder);
    this.kitchenGateway.emitOrderUpdated(serialized);
    for (const ticket of result.syncedTickets) {
      this.kitchenGateway.emitTicketEvent('kitchen.ticket.updated', ticket);
    }
    if (result.inventoryMutation?.alerts.length) {
      void this.inventoryService?.dispatchLowStockNotifications(
        result.inventoryMutation.alerts,
      );
    }
    if (
      serialized.status === OrderStatus.PREPARING ||
      serialized.status === OrderStatus.READY
    ) {
      void this.notificationsService?.triggerOrderEvent({
        restaurantId: serialized.restaurantId,
        branchId: serialized.branchId,
        orderId: serialized.id,
        orderNumber: serialized.orderNumber,
        tableNumber: serialized.table?.tableNumber ?? 'DELIVERY',
        customerId: serialized.customerId,
        customerWhatsapp: serialized.customerWhatsapp,
        eventType:
          serialized.status === OrderStatus.PREPARING
            ? NotificationEventType.ORDER_PREPARING
            : NotificationEventType.ORDER_READY,
      });
    }

    return serialized;
  }

  private async terminateOrder(
    tenant: TenantContext,
    orderId: string,
    actorUserId: string,
    targetStatus: typeof OrderStatus.REJECTED | typeof OrderStatus.CANCELLED,
    reason: string,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    assertOrderTransitionAuthorized(targetStatus, tenant.permissions);

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.order.findFirst({
        where: {
          id: orderId,
          branchId,
          restaurantId: tenant.restaurantId,
        },
        select: { id: true, orderNumber: true, status: true },
      });
      if (!existing) {
        throw new NotFoundException('Order not found in this branch');
      }

      assertValidOrderTransition(existing.status, targetStatus);

      const now = new Date();
      await tx.order.update({
        where: { id: existing.id },
        data: {
          status: targetStatus,
          ...(targetStatus === OrderStatus.REJECTED
            ? { rejectedAt: now }
            : { cancelledAt: now }),
        },
      });

      if (this.inventoryService) {
        await this.inventoryService.reverseForOrderTx(tx, {
          restaurantId: tenant.restaurantId,
          branchId,
          orderId: existing.id,
          orderNumber: existing.orderNumber,
          previousOrderStatus: existing.status,
          actorUserId,
          reason: `Reversal on ${targetStatus}: ${reason.trim()}`,
        });
      }

      await tx.orderItem.updateMany({
        where: {
          orderId: existing.id,
          restaurantId: tenant.restaurantId,
          status: { not: OrderItemStatus.SERVED },
        },
        data: { status: OrderItemStatus.CANCELLED },
      });

      await tx.orderCancellation.create({
        data: {
          restaurantId: tenant.restaurantId,
          orderId: existing.id,
          previousStatus: existing.status,
          cancellationType: targetStatus,
          reason: reason.trim(),
          actorUserId,
        },
      });

      const syncedTickets = await this.syncKitchenTicketsForOrderTx(
        tx,
        tenant.restaurantId,
        existing.id,
        targetStatus,
        now,
      );

      await tx.orderStatusHistory.create({
        data: {
          restaurantId: tenant.restaurantId,
          orderId: existing.id,
          fromStatus: existing.status,
          toStatus: targetStatus,
          changedByUserId: actorUserId,
          reason: reason.trim(),
        },
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action:
            targetStatus === OrderStatus.REJECTED
              ? 'ORDER_REJECTED'
              : 'ORDER_CANCELLED',
          entityType: 'Order',
          entityId: existing.id,
          metadata: {
            previousStatus: existing.status,
            reason: reason.trim(),
          },
          ipAddress,
        },
        tx,
      );

      const updatedOrder = await tx.order.findUniqueOrThrow({
        where: { id: existing.id },
        select: ORDER_FULL_SELECT,
      });

      return { updatedOrder, syncedTickets };
    });

    const serialized = serializeOrder(result.updatedOrder);
    this.kitchenGateway.emitOrderUpdated(serialized);
    for (const ticket of result.syncedTickets) {
      this.kitchenGateway.emitTicketEvent('kitchen.ticket.updated', ticket);
    }

    return serialized;
  }

  private async syncKitchenTicketsForOrderTx(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    orderId: string,
    orderStatus: OrderStatus,
    now: Date,
  ): Promise<SelectedKitchenTicket[]> {
    const ticketStatusMap: Partial<Record<OrderStatus, KitchenTicketStatus>> = {
      [OrderStatus.PREPARING]: KitchenTicketStatus.PREPARING,
      [OrderStatus.READY]: KitchenTicketStatus.READY,
      [OrderStatus.SERVED]: KitchenTicketStatus.SERVED,
      [OrderStatus.CANCELLED]: KitchenTicketStatus.CANCELLED,
      [OrderStatus.REJECTED]: KitchenTicketStatus.CANCELLED,
    };

    const nextTicketStatus = ticketStatusMap[orderStatus];
    if (!nextTicketStatus) {
      return [];
    }

    const tickets = await tx.kitchenTicket.findMany({
      where: {
        orderId,
        restaurantId,
        status: { notIn: [KitchenTicketStatus.SERVED, KitchenTicketStatus.CANCELLED] },
      },
      select: { id: true },
    });

    if (tickets.length === 0) {
      return [];
    }

    const ticketIds = tickets.map((t) => t.id);

    await tx.kitchenTicket.updateMany({
      where: { id: { in: ticketIds } },
      data: {
        status: nextTicketStatus,
        ...(nextTicketStatus === KitchenTicketStatus.PREPARING
          ? { startedAt: now }
          : {}),
        ...(nextTicketStatus === KitchenTicketStatus.READY
          ? { readyAt: now }
          : {}),
        ...(nextTicketStatus === KitchenTicketStatus.SERVED
          ? { servedAt: now }
          : {}),
        ...(nextTicketStatus === KitchenTicketStatus.CANCELLED
          ? { cancelledAt: now }
          : {}),
      },
    });

    const itemStatusMap: Partial<Record<OrderStatus, OrderItemStatus>> = {
      [OrderStatus.PREPARING]: OrderItemStatus.PREPARING,
      [OrderStatus.READY]: OrderItemStatus.READY,
      [OrderStatus.SERVED]: OrderItemStatus.SERVED,
      [OrderStatus.CANCELLED]: OrderItemStatus.CANCELLED,
    };

    const nextItemStatus = itemStatusMap[orderStatus];
    if (nextItemStatus) {
      await tx.orderItem.updateMany({
        where: {
          orderId,
          restaurantId,
          status: { not: OrderItemStatus.CANCELLED },
        },
        data: { status: nextItemStatus },
      });
      await tx.kitchenTicketItem.updateMany({
        where: {
          ticketId: { in: ticketIds },
          restaurantId,
          status: { not: OrderItemStatus.CANCELLED },
        },
        data: { status: nextItemStatus },
      });
    }

    return tx.kitchenTicket.findMany({
      where: { id: { in: ticketIds } },
      select: KITCHEN_TICKET_SELECT,
    });
  }

  private async computeOrderLines(
    restaurantId: string,
    branchId: string,
    itemsDto: OrderItemSelectionDto[],
  ) {
    const validatedPrices = await this.menuService.validateItemsForBranchOrder(
      restaurantId,
      branchId,
      itemsDto.map((item) => ({
        menuItemId: item.menuItemId,
        variantId: item.variantId,
        addons: item.addons,
      })),
    );

    let subtotalAmount = new Prisma.Decimal(0);
    const computedItems = itemsDto.map((itemDto, index) => {
      const priceInfo = validatedPrices[index];
      const itemQty = new Prisma.Decimal(itemDto.quantity);
      const baseLine = priceInfo.unitPrice.mul(itemQty);

      const computedAddons = priceInfo.addons.map((addon) => {
        const addonTotal = addon.unitPrice
          .mul(new Prisma.Decimal(addon.quantity))
          .mul(itemQty);
        return {
          addonId: addon.addonId,
          addonName: addon.name,
          quantity: addon.quantity,
          unitPrice: addon.unitPrice,
          totalPrice: addonTotal,
        };
      });

      const addonsSum = computedAddons.reduce(
        (acc, a) => acc.add(a.totalPrice),
        new Prisma.Decimal(0),
      );
      const lineTotal = baseLine.add(addonsSum);
      subtotalAmount = subtotalAmount.add(lineTotal);

      return {
        menuItemId: priceInfo.menuItemId,
        variantId: priceInfo.variantId,
        itemName: priceInfo.itemName,
        variantName: priceInfo.variantName,
        quantity: itemDto.quantity,
        unitPrice: priceInfo.unitPrice,
        totalPrice: lineTotal,
        specialInstructions: itemDto.specialInstructions?.trim() || null,
        addons: computedAddons,
      };
    });

    return { subtotalAmount, computedItems };
  }

  private async createOrderLinesTx(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    orderId: string,
    computedItems: Awaited<
      ReturnType<OrdersService['computeOrderLines']>
    >['computedItems'],
  ): Promise<string[]> {
    const createdIds: string[] = [];
    for (const item of computedItems) {
      const createdItem = await tx.orderItem.create({
        data: {
          restaurantId,
          orderId,
          menuItemId: item.menuItemId,
          variantId: item.variantId,
          itemName: item.itemName,
          variantName: item.variantName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice,
          specialInstructions: item.specialInstructions,
        },
        select: { id: true },
      });
      createdIds.push(createdItem.id);

      if (item.addons.length > 0) {
        await tx.orderItemAddon.createMany({
          data: item.addons.map((addon) => ({
            restaurantId,
            orderItemId: createdItem.id,
            addonId: addon.addonId,
            addonName: addon.addonName,
            quantity: addon.quantity,
            unitPrice: addon.unitPrice,
            totalPrice: addon.totalPrice,
          })),
        });
      }
    }
    return createdIds;
  }

  private async upsertConsentTx(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    customerId: string,
    purpose: ConsentPurpose,
    isGranted: boolean,
    now: Date,
  ): Promise<void> {
    await tx.customerConsent.upsert({
      where: {
        customerId_channel_purpose: {
          customerId,
          channel: ConsentChannel.WHATSAPP,
          purpose,
        },
      },
      create: {
        restaurantId,
        customerId,
        channel: ConsentChannel.WHATSAPP,
        purpose,
        isGranted,
        source: 'QR_ORDER',
        grantedAt: isGranted ? now : null,
        revokedAt: isGranted ? null : now,
      },
      update: {
        isGranted,
        source: 'QR_ORDER',
        grantedAt: isGranted ? now : undefined,
        revokedAt: isGranted ? null : now,
      },
    });
  }

  private requireBranchId(tenant: TenantContext): string {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is missing');
    }
    return tenant.branchId;
  }

  private normalizePhone(raw: string): string {
    const trimmed = raw.trim();
    return trimmed.startsWith('+') ? trimmed : `+91${trimmed}`;
  }

  private generateOrderNumber(now: Date): string {
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, '0');
    const d = String(now.getUTCDate()).padStart(2, '0');
    const suffix = randomBytes(3).toString('hex').toUpperCase();
    return `ORD-${y}${m}${d}-${suffix}`;
  }

  private generateTicketNumber(now: Date): string {
    const hh = String(now.getUTCHours()).padStart(2, '0');
    const mm = String(now.getUTCMinutes()).padStart(2, '0');
    const suffix = randomBytes(2).toString('hex').toUpperCase();
    return `KOT-${hh}${mm}-${suffix}`;
  }
}
