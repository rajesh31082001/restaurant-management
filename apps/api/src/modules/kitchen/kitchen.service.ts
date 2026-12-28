import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  KitchenTicketStatus,
  NotificationEventType,
  OrderItemStatus,
  OrderStatus,
  Prisma,
} from '../../generated/prisma/client.js';
import type { TenantContext } from '../../common/security/auth-types.js';
import { Permission } from '../../common/security/permissions.js';
import { PrismaService } from '../../database/prisma.service.js';
import { KitchenGateway } from '../../gateways/kitchen.gateway.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ORDER_FULL_SELECT, serializeOrder } from '../orders/orders.mapper.js';
import type {
  CreateKitchenStationDto,
  ListKitchenTicketsQueryDto,
  UpdateKitchenStationDto,
} from './dto/kitchen.dto.js';
import { KITCHEN_TICKET_SELECT } from './kitchen.mapper.js';

const ALLOWED_TICKET_TRANSITIONS: Record<
  KitchenTicketStatus,
  readonly KitchenTicketStatus[]
> = {
  [KitchenTicketStatus.PENDING]: [
    KitchenTicketStatus.PREPARING,
    KitchenTicketStatus.READY,
    KitchenTicketStatus.CANCELLED,
  ],
  [KitchenTicketStatus.PREPARING]: [
    KitchenTicketStatus.READY,
    KitchenTicketStatus.CANCELLED,
  ],
  [KitchenTicketStatus.READY]: [KitchenTicketStatus.SERVED],
  [KitchenTicketStatus.SERVED]: [],
  [KitchenTicketStatus.CANCELLED]: [],
};

@Injectable()
export class KitchenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly kitchenGateway: KitchenGateway,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  // --------------------------------
  // KITCHEN STATIONS
  // --------------------------------

  async listStations(tenant: TenantContext) {
    const branchId = this.requireBranchId(tenant);
    return this.prisma.kitchenStation.findMany({
      where: { restaurantId: tenant.restaurantId, branchId },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
  }

  async createStation(
    tenant: TenantContext,
    actorUserId: string,
    dto: CreateKitchenStationDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (dto.isDefault) {
          await tx.kitchenStation.updateMany({
            where: {
              restaurantId: tenant.restaurantId,
              branchId,
              isDefault: true,
            },
            data: { isDefault: false },
          });
        }

        const station = await tx.kitchenStation.create({
          data: {
            restaurantId: tenant.restaurantId,
            branchId,
            name: dto.name.trim(),
            code: dto.code.trim().toUpperCase(),
            isDefault: dto.isDefault ?? false,
          },
        });

        await this.auditService.record(
          {
            restaurantId: tenant.restaurantId,
            branchId,
            actorUserId,
            action: 'KITCHEN_STATION_CREATED',
            entityType: 'KitchenStation',
            entityId: station.id,
            metadata: { code: station.code },
            ipAddress,
          },
          tx,
        );

        return station;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Kitchen station code already exists in this branch',
        );
      }
      throw error;
    }
  }

  async updateStation(
    tenant: TenantContext,
    stationId: string,
    actorUserId: string,
    dto: UpdateKitchenStationDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.kitchenStation.findFirst({
        where: { id: stationId, branchId, restaurantId: tenant.restaurantId },
        select: { id: true },
      });
      if (!existing) {
        throw new NotFoundException('Kitchen station not found in this branch');
      }

      if (dto.isDefault) {
        await tx.kitchenStation.updateMany({
          where: {
            restaurantId: tenant.restaurantId,
            branchId,
            isDefault: true,
            id: { not: stationId },
          },
          data: { isDefault: false },
        });
      }

      const updated = await tx.kitchenStation.update({
        where: { id: stationId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'KITCHEN_STATION_UPDATED',
          entityType: 'KitchenStation',
          entityId: stationId,
          ipAddress,
        },
        tx,
      );

      return updated;
    });
  }

  // --------------------------------
  // KITCHEN TICKETS & ITEM PREPARATION
  // --------------------------------

  async listTickets(
    tenant: TenantContext,
    query: ListKitchenTicketsQueryDto,
  ) {
    const branchId = this.requireBranchId(tenant);
    return this.prisma.kitchenTicket.findMany({
      where: {
        restaurantId: tenant.restaurantId,
        branchId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.stationId ? { stationId: query.stationId } : {}),
      },
      orderBy: [{ createdAt: 'asc' }],
      select: KITCHEN_TICKET_SELECT,
    });
  }

  async assignStation(
    tenant: TenantContext,
    ticketId: string,
    actorUserId: string,
    stationId: string,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);

    const updated = await this.prisma.$transaction(async (tx) => {
      const [ticket, station] = await Promise.all([
        tx.kitchenTicket.findFirst({
          where: { id: ticketId, branchId, restaurantId: tenant.restaurantId },
          select: { id: true },
        }),
        tx.kitchenStation.findFirst({
          where: {
            id: stationId,
            branchId,
            restaurantId: tenant.restaurantId,
            isActive: true,
          },
          select: { id: true },
        }),
      ]);

      if (!ticket) {
        throw new NotFoundException('Kitchen ticket not found in this branch');
      }
      if (!station) {
        throw new NotFoundException(
          'Active kitchen station not found in this branch',
        );
      }

      const next = await tx.kitchenTicket.update({
        where: { id: ticketId },
        data: { stationId },
        select: KITCHEN_TICKET_SELECT,
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'KITCHEN_TICKET_STATION_ASSIGNED',
          entityType: 'KitchenTicket',
          entityId: ticketId,
          metadata: { stationId },
          ipAddress,
        },
        tx,
      );

      return next;
    });

    this.kitchenGateway.emitTicketEvent('kitchen.ticket.updated', updated);
    return updated;
  }

  async updateTicketStatus(
    tenant: TenantContext,
    ticketId: string,
    actorUserId: string,
    nextStatus: KitchenTicketStatus,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);

    if (
      nextStatus === KitchenTicketStatus.SERVED &&
      !tenant.permissions.has(Permission.ORDER_MANAGE)
    ) {
      throw new ForbiddenException(
        'Insufficient permissions to mark ticket SERVED',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.kitchenTicket.findFirst({
        where: { id: ticketId, branchId, restaurantId: tenant.restaurantId },
        select: {
          id: true,
          orderId: true,
          status: true,
          order: { select: { status: true } },
        },
      });
      if (!existing) {
        throw new NotFoundException('Kitchen ticket not found in this branch');
      }

      const allowed = ALLOWED_TICKET_TRANSITIONS[existing.status] ?? [];
      if (!allowed.includes(nextStatus)) {
        throw new BadRequestException(
          `Invalid kitchen ticket transition from ${existing.status} to ${nextStatus}`,
        );
      }

      const now = new Date();
      await tx.kitchenTicket.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          ...(nextStatus === KitchenTicketStatus.PREPARING
            ? { startedAt: now }
            : {}),
          ...(nextStatus === KitchenTicketStatus.READY ? { readyAt: now } : {}),
          ...(nextStatus === KitchenTicketStatus.SERVED
            ? { servedAt: now }
            : {}),
          ...(nextStatus === KitchenTicketStatus.CANCELLED
            ? { cancelledAt: now }
            : {}),
        },
      });

      const itemStatusMap: Partial<
        Record<KitchenTicketStatus, OrderItemStatus>
      > = {
        [KitchenTicketStatus.PREPARING]: OrderItemStatus.PREPARING,
        [KitchenTicketStatus.READY]: OrderItemStatus.READY,
        [KitchenTicketStatus.SERVED]: OrderItemStatus.SERVED,
        [KitchenTicketStatus.CANCELLED]: OrderItemStatus.CANCELLED,
      };
      const itemStatus = itemStatusMap[nextStatus];
      if (itemStatus) {
        await tx.kitchenTicketItem.updateMany({
          where: {
            ticketId: existing.id,
            restaurantId: tenant.restaurantId,
            status: { not: OrderItemStatus.CANCELLED },
          },
          data: { status: itemStatus },
        });
        await tx.orderItem.updateMany({
          where: {
            orderId: existing.orderId,
            restaurantId: tenant.restaurantId,
            status: { not: OrderItemStatus.CANCELLED },
          },
          data: { status: itemStatus },
        });
      }

      const orderStatusMap: Partial<Record<KitchenTicketStatus, OrderStatus>> =
        {
          [KitchenTicketStatus.PREPARING]: OrderStatus.PREPARING,
          [KitchenTicketStatus.READY]: OrderStatus.READY,
          [KitchenTicketStatus.SERVED]: OrderStatus.SERVED,
        };
      const targetOrderStatus = orderStatusMap[nextStatus];
      let updatedOrder = null;

      if (targetOrderStatus && existing.order.status !== targetOrderStatus) {
        await tx.order.update({
          where: { id: existing.orderId },
          data: {
            status: targetOrderStatus,
            ...(targetOrderStatus === OrderStatus.PREPARING
              ? { preparingAt: now }
              : {}),
            ...(targetOrderStatus === OrderStatus.READY
              ? { readyAt: now }
              : {}),
            ...(targetOrderStatus === OrderStatus.SERVED
              ? { servedAt: now }
              : {}),
          },
        });

        await tx.orderStatusHistory.create({
          data: {
            restaurantId: tenant.restaurantId,
            orderId: existing.orderId,
            fromStatus: existing.order.status,
            toStatus: targetOrderStatus,
            changedByUserId: actorUserId,
            reason: `Kitchen ticket updated to ${nextStatus}`,
          },
        });

        updatedOrder = await tx.order.findUniqueOrThrow({
          where: { id: existing.orderId },
          select: ORDER_FULL_SELECT,
        });
      }

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'KITCHEN_TICKET_STATUS_UPDATED',
          entityType: 'KitchenTicket',
          entityId: existing.id,
          metadata: { fromStatus: existing.status, toStatus: nextStatus },
          ipAddress,
        },
        tx,
      );

      const ticket = await tx.kitchenTicket.findUniqueOrThrow({
        where: { id: existing.id },
        select: KITCHEN_TICKET_SELECT,
      });

      return { ticket, updatedOrder };
    });

    this.kitchenGateway.emitTicketEvent('kitchen.ticket.updated', result.ticket);
    if (result.updatedOrder) {
      const serialized = serializeOrder(result.updatedOrder);
      this.kitchenGateway.emitOrderUpdated(serialized);
      this.emitOrderPrepNotification(serialized);
    }

    return result.ticket;
  }

  async updateTicketItemStatus(
    tenant: TenantContext,
    ticketId: string,
    ticketItemId: string,
    actorUserId: string,
    nextItemStatus: OrderItemStatus,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);

    const result = await this.prisma.$transaction(async (tx) => {
      const ticketItem = await tx.kitchenTicketItem.findFirst({
        where: {
          id: ticketItemId,
          ticketId,
          restaurantId: tenant.restaurantId,
          ticket: { branchId },
        },
        select: {
          id: true,
          orderItemId: true,
          ticket: {
            select: {
              id: true,
              orderId: true,
              status: true,
              order: { select: { status: true } },
            },
          },
        },
      });

      if (!ticketItem) {
        throw new NotFoundException(
          'Kitchen ticket item not found in this branch',
        );
      }

      await tx.kitchenTicketItem.update({
        where: { id: ticketItem.id },
        data: { status: nextItemStatus },
      });

      await tx.orderItem.update({
        where: { id: ticketItem.orderItemId },
        data: { status: nextItemStatus },
      });

      const siblingItems = await tx.kitchenTicketItem.findMany({
        where: { ticketId, restaurantId: tenant.restaurantId },
        select: { status: true },
      });

      const activeItems = siblingItems.filter(
        (i) => i.status !== OrderItemStatus.CANCELLED,
      );

      let targetTicketStatus: KitchenTicketStatus | null = null;
      if (
        activeItems.length > 0 &&
        activeItems.every(
          (i) =>
            i.status === OrderItemStatus.READY ||
            i.status === OrderItemStatus.SERVED,
        )
      ) {
        targetTicketStatus = KitchenTicketStatus.READY;
      } else if (
        activeItems.some((i) => i.status === OrderItemStatus.PREPARING) &&
        ticketItem.ticket.status === KitchenTicketStatus.PENDING
      ) {
        targetTicketStatus = KitchenTicketStatus.PREPARING;
      }

      const now = new Date();
      let updatedOrder = null;

      if (
        targetTicketStatus &&
        targetTicketStatus !== ticketItem.ticket.status
      ) {
        await tx.kitchenTicket.update({
          where: { id: ticketId },
          data: {
            status: targetTicketStatus,
            ...(targetTicketStatus === KitchenTicketStatus.PREPARING
              ? { startedAt: now }
              : {}),
            ...(targetTicketStatus === KitchenTicketStatus.READY
              ? { readyAt: now }
              : {}),
          },
        });

        const mappedOrderStatus =
          targetTicketStatus === KitchenTicketStatus.READY
            ? OrderStatus.READY
            : OrderStatus.PREPARING;

        if (ticketItem.ticket.order.status !== mappedOrderStatus) {
          await tx.order.update({
            where: { id: ticketItem.ticket.orderId },
            data: {
              status: mappedOrderStatus,
              ...(mappedOrderStatus === OrderStatus.PREPARING
                ? { preparingAt: now }
                : { readyAt: now }),
            },
          });

          await tx.orderStatusHistory.create({
            data: {
              restaurantId: tenant.restaurantId,
              orderId: ticketItem.ticket.orderId,
              fromStatus: ticketItem.ticket.order.status,
              toStatus: mappedOrderStatus,
              changedByUserId: actorUserId,
              reason: `All/active kitchen items updated (${mappedOrderStatus})`,
            },
          });

          updatedOrder = await tx.order.findUniqueOrThrow({
            where: { id: ticketItem.ticket.orderId },
            select: ORDER_FULL_SELECT,
          });
        }
      }

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'KITCHEN_ITEM_STATUS_UPDATED',
          entityType: 'KitchenTicketItem',
          entityId: ticketItem.id,
          metadata: { status: nextItemStatus },
          ipAddress,
        },
        tx,
      );

      const ticket = await tx.kitchenTicket.findUniqueOrThrow({
        where: { id: ticketId },
        select: KITCHEN_TICKET_SELECT,
      });

      return { ticket, updatedOrder };
    });

    this.kitchenGateway.emitTicketEvent('kitchen.ticket.updated', result.ticket);
    if (result.updatedOrder) {
      const serialized = serializeOrder(result.updatedOrder);
      this.kitchenGateway.emitOrderUpdated(serialized);
      this.emitOrderPrepNotification(serialized);
    }

    return result.ticket;
  }

  private emitOrderPrepNotification(
    serialized: ReturnType<typeof serializeOrder>,
  ): void {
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
  }

  private requireBranchId(tenant: TenantContext): string {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is missing');
    }
    return tenant.branchId;
  }
}
