import { randomBytes } from 'node:crypto';
import { BadRequestException, Injectable } from '@nestjs/common';
import {
  ConsentChannel,
  ConsentPurpose,
  OrderStatus,
  Prisma,
  TableSessionStatus,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { MenuService } from '../menu/menu.service.js';
import { TablesService } from '../tables/tables.service.js';
import type {
  CreateWaiterCallDto,
  PlaceCustomerOrderDto,
  RequestBillDto,
} from './dto/customer-orders.dto.js';
import { ORDER_FULL_SELECT, serializeOrder } from './orders.mapper.js';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tablesService: TablesService,
    private readonly menuService: MenuService,
    private readonly auditService: AuditService,
  ) {}

  async placeCustomerOrder(
    qrToken: string,
    dto: PlaceCustomerOrderDto,
    ipAddress?: string,
  ) {
    const normalizedWhatsapp = this.normalizePhone(dto.whatsappNumber);

    const sessionCtx = await this.tablesService.startOrJoinQrSession(
      qrToken,
      {
        customerPhone: normalizedWhatsapp,
      },
      ipAddress,
    );

    if (!sessionCtx.restaurant.allowOnlineOrders) {
      throw new BadRequestException(
        'Online QR ordering is currently disabled for this restaurant',
      );
    }

    const restaurantId = sessionCtx.restaurant.id;
    const branchId = sessionCtx.branch.id;
    const tableId = sessionCtx.table.id;
    const tableSessionId = sessionCtx.session.id;

    const existingOrder = await this.prisma.order.findUnique({
      where: {
        branchId_idempotencyKey: {
          branchId,
          idempotencyKey: dto.idempotencyKey.trim(),
        },
      },
      select: ORDER_FULL_SELECT,
    });

    if (existingOrder) {
      return {
        isDuplicate: true,
        order: serializeOrder(existingOrder),
      };
    }

    const validatedPrices = await this.menuService.validateItemsForBranchOrder(
      restaurantId,
      branchId,
      dto.items.map((item) => ({
        menuItemId: item.menuItemId,
        variantId: item.variantId,
        addons: item.addons,
      })),
    );

    let subtotalAmount = new Prisma.Decimal(0);
    const computedItems = dto.items.map((itemDto, index) => {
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
            customerId: customer.id,
            orderNumber,
            idempotencyKey: dto.idempotencyKey.trim(),
            status: OrderStatus.PLACED,
            subtotalAmount,
            discountAmount,
            taxAmount,
            totalAmount,
            currency: sessionCtx.restaurant.currency,
            specialInstructions: dto.specialInstructions?.trim() || null,
            customerWhatsapp: normalizedWhatsapp,
            placedAt: now,
          },
          select: { id: true },
        });

        for (const item of computedItems) {
          const createdItem = await tx.orderItem.create({
            data: {
              restaurantId,
              orderId: order.id,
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

        await tx.orderStatusHistory.create({
          data: {
            restaurantId,
            orderId: order.id,
            fromStatus: null,
            toStatus: OrderStatus.PLACED,
            reason: 'Customer placed order via QR menu',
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

      return {
        isDuplicate: false,
        order: serializeOrder(created),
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
          select: ORDER_FULL_SELECT,
        });
        if (concurrent) {
          return {
            isDuplicate: true,
            order: serializeOrder(concurrent),
          };
        }
      }
      throw error;
    }
  }

  async getCustomerSessionOrders(qrToken: string) {
    const resolved = await this.tablesService.resolveQrToken(qrToken);

    if (!resolved.activeSession) {
      return {
        ...resolved,
        orders: [],
      };
    }

    const orders = await this.prisma.order.findMany({
      where: {
        restaurantId: resolved.restaurant.id,
        branchId: resolved.branch.id,
        tableSessionId: resolved.activeSession.id,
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

    return this.prisma.$transaction(async (tx) => {
      const waiterCall = await tx.waiterCall.create({
        data: {
          restaurantId: sessionCtx.restaurant.id,
          branchId: sessionCtx.branch.id,
          tableId: sessionCtx.table.id,
          tableSessionId: sessionCtx.session.id,
          reason: dto.reason?.trim() || 'Assistance requested',
        },
        select: {
          id: true,
          tableId: true,
          tableSessionId: true,
          reason: true,
          status: true,
          createdAt: true,
        },
      });

      await this.auditService.record(
        {
          restaurantId: sessionCtx.restaurant.id,
          branchId: sessionCtx.branch.id,
          action: 'WAITER_CALL_CREATED',
          entityType: 'WaiterCall',
          entityId: waiterCall.id,
          metadata: {
            tableId: sessionCtx.table.id,
            tableNumber: sessionCtx.table.tableNumber,
          },
          ipAddress,
        },
        tx,
      );

      return waiterCall;
    });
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

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.tableSession.update({
        where: { id: activeSessionId },
        data: {
          status: TableSessionStatus.BILL_REQUESTED,
          ...(dto.notes ? { notes: dto.notes.trim() } : {}),
        },
        select: {
          id: true,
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

      return updated;
    });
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
}
