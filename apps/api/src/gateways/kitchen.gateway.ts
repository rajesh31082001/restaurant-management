import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { isUUID } from 'class-validator';
import type { Server, Socket } from 'socket.io';
import { Public } from '../common/security/decorators.js';
import type { AccessTokenPayload } from '../common/security/guards/jwt-auth.guard.js';
import {
  Permission,
  resolveEffectivePermissions,
} from '../common/security/permissions.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  BranchStatus,
  KitchenTicketStatus,
  MembershipStatus,
  OrderStatus,
  RestaurantStatus,
  TableSessionStatus,
  TenantRole,
  UserStatus,
  WaiterCallStatus,
} from '../generated/prisma/enums.js';
import {
  KITCHEN_TICKET_SELECT,
  type SelectedKitchenTicket,
} from '../modules/kitchen/kitchen.mapper.js';
import { ORDER_FULL_SELECT, serializeOrder } from '../modules/orders/orders.mapper.js';

interface SocketUserData {
  id: string;
  email: string;
  name: string;
  isPlatformAdmin: boolean;
}

interface SocketQrSessionData {
  restaurantId: string;
  branchId: string;
  tableId: string;
  sessionId: string | null;
}

interface AuthenticatedSocket extends Socket {
  data: {
    user?: SocketUserData;
    qrSession?: SocketQrSessionData;
  };
}

export interface KdsEventEnvelope<T> {
  eventId: string;
  occurredAt: string;
  payload: T;
}

@Public()
@Injectable()
@WebSocketGateway({
  cors: {
    origin: true,
    credentials: true,
  },
})
export class KitchenGateway implements OnGatewayInit, OnGatewayDisconnect {
  private readonly logger = new Logger(KitchenGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  afterInit(server: Server): void {
    server.use(async (socket: AuthenticatedSocket, next) => {
      try {
        const token = this.extractJwtToken(socket);
        const qrToken =
          typeof socket.handshake.auth?.qrToken === 'string'
            ? socket.handshake.auth.qrToken.trim()
            : undefined;

        if (token) {
          const user = await this.authenticateStaffSocket(token);
          if (!user) {
            next(new Error('Unauthorized'));
            return;
          }
          socket.data.user = user;
          next();
          return;
        }

        if (qrToken) {
          const qrSession = await this.authenticateQrSocket(qrToken);
          if (!qrSession) {
            next(new Error('Unauthorized'));
            return;
          }
          socket.data.qrSession = qrSession;
          next();
          return;
        }

        next(new Error('Unauthorized'));
      } catch {
        next(new Error('Unauthorized'));
      }
    });
  }

  handleDisconnect(client: AuthenticatedSocket): void {
    this.logger.debug(`Socket disconnected: ${client.id}`);
  }

  @SubscribeMessage('join_branch')
  async handleJoinBranch(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: { branchId?: string },
  ) {
    const user = client.data.user;
    const branchId = body?.branchId;

    if (!user || !branchId || !isUUID(branchId)) {
      return { ok: false, error: 'Unauthorized or invalid branchId' };
    }

    const authorized = await this.canAccessBranchOrders(user, branchId);
    if (!authorized) {
      return { ok: false, error: 'Forbidden' };
    }

    const room = this.branchRoom(branchId);
    await client.join(room);

    const snapshot = await this.buildBranchKdsSnapshot(branchId);
    client.emit('kds_snapshot', {
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      payload: snapshot,
    });

    return { ok: true, branchId, snapshot };
  }

  @SubscribeMessage('join_table_session')
  async handleJoinTableSession(
    @ConnectedSocket() client: AuthenticatedSocket,
  ) {
    const qrSession = client.data.qrSession;
    if (!qrSession?.sessionId) {
      return { ok: false, error: 'No active table session for QR token' };
    }

    await client.join(this.sessionRoom(qrSession.sessionId));
    return { ok: true, sessionId: qrSession.sessionId };
  }

  emitOrderCreated(order: ReturnType<typeof serializeOrder>): void {
    if (!this.server) return;
    const envelope: KdsEventEnvelope<ReturnType<typeof serializeOrder>> = {
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      payload: order,
    };
    this.server.to(this.branchRoom(order.branchId)).emit('order.created', envelope);
    if (order.tableSessionId) {
      this.server
        .to(this.sessionRoom(order.tableSessionId))
        .emit('order.created', envelope);
    }
  }

  emitOrderUpdated(order: ReturnType<typeof serializeOrder>): void {
    if (!this.server) return;
    const envelope: KdsEventEnvelope<ReturnType<typeof serializeOrder>> = {
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      payload: order,
    };
    this.server.to(this.branchRoom(order.branchId)).emit('order.updated', envelope);
    if (order.tableSessionId) {
      this.server
        .to(this.sessionRoom(order.tableSessionId))
        .emit('order.updated', envelope);
    }
  }

  emitTicketEvent(
    eventName: 'kitchen.ticket.created' | 'kitchen.ticket.updated',
    ticket: SelectedKitchenTicket,
  ): void {
    if (!this.server) return;
    const envelope: KdsEventEnvelope<SelectedKitchenTicket> = {
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      payload: ticket,
    };
    this.server.to(this.branchRoom(ticket.branchId)).emit(eventName, envelope);
  }

  emitWaiterCallEvent(
    eventName: 'waiter_call.created' | 'waiter_call.updated',
    waiterCall: { branchId: string; tableSessionId?: string | null },
  ): void {
    if (!this.server) return;
    const envelope: KdsEventEnvelope<typeof waiterCall> = {
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      payload: waiterCall,
    };
    this.server
      .to(this.branchRoom(waiterCall.branchId))
      .emit(eventName, envelope);
    if (waiterCall.tableSessionId) {
      this.server
        .to(this.sessionRoom(waiterCall.tableSessionId))
        .emit(eventName, envelope);
    }
  }

  emitTableSessionUpdated(session: { id: string; branchId: string }): void {
    if (!this.server) return;
    const envelope: KdsEventEnvelope<typeof session> = {
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      payload: session,
    };
    this.server
      .to(this.branchRoom(session.branchId))
      .emit('table_session.updated', envelope);
    this.server
      .to(this.sessionRoom(session.id))
      .emit('table_session.updated', envelope);
  }

  emitInvoiceUpdated(invoice: {
    id: string;
    branchId: string;
    tableSessionId?: string | null;
  }): void {
    if (!this.server) return;
    const envelope: KdsEventEnvelope<typeof invoice> = {
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      payload: invoice,
    };
    this.server
      .to(this.branchRoom(invoice.branchId))
      .emit('invoice.updated', envelope);
    if (invoice.tableSessionId) {
      this.server
        .to(this.sessionRoom(invoice.tableSessionId))
        .emit('invoice.updated', envelope);
    }
  }

  emitPaymentUpdated(payment: {
    id: string;
    branchId: string;
    invoiceId: string;
    tableSessionId?: string | null;
  }): void {
    if (!this.server) return;
    const envelope: KdsEventEnvelope<typeof payment> = {
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      payload: payment,
    };
    this.server
      .to(this.branchRoom(payment.branchId))
      .emit('payment.updated', envelope);
    if (payment.tableSessionId) {
      this.server
        .to(this.sessionRoom(payment.tableSessionId))
        .emit('payment.updated', envelope);
    }
  }

  private async buildBranchKdsSnapshot(branchId: string) {
    const [activeOrders, activeTickets, openWaiterCalls] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          branchId,
          status: {
            in: [
              OrderStatus.PLACED,
              OrderStatus.ACCEPTED,
              OrderStatus.PREPARING,
              OrderStatus.READY,
              OrderStatus.SERVED,
            ],
          },
        },
        orderBy: { placedAt: 'asc' },
        select: ORDER_FULL_SELECT,
      }),
      this.prisma.kitchenTicket.findMany({
        where: {
          branchId,
          status: {
            in: [
              KitchenTicketStatus.PENDING,
              KitchenTicketStatus.PREPARING,
              KitchenTicketStatus.READY,
            ],
          },
        },
        orderBy: { createdAt: 'asc' },
        select: KITCHEN_TICKET_SELECT,
      }),
      this.prisma.waiterCall.findMany({
        where: {
          branchId,
          status: {
            in: [WaiterCallStatus.OPEN, WaiterCallStatus.ACKNOWLEDGED],
          },
        },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          branchId: true,
          tableId: true,
          tableSessionId: true,
          reason: true,
          status: true,
          acknowledgedByUserId: true,
          acknowledgedAt: true,
          createdAt: true,
          table: {
            select: { id: true, tableNumber: true, label: true },
          },
        },
      }),
    ]);

    return {
      branchId,
      activeOrders: activeOrders.map((order) => serializeOrder(order)),
      activeTickets,
      openWaiterCalls,
    };
  }

  private async authenticateStaffSocket(
    token: string,
  ): Promise<SocketUserData | null> {
    try {
      const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(
        token,
        {
          secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        },
      );
      if (
        payload.type !== 'access' ||
        !isUUID(payload.sub) ||
        !isUUID(payload.sid)
      ) {
        return null;
      }

      const session = await this.prisma.authSession.findUnique({
        where: { id: payload.sid },
        select: {
          userId: true,
          revokedAt: true,
          expiresAt: true,
          user: {
            select: {
              id: true,
              email: true,
              name: true,
              isPlatformAdmin: true,
              status: true,
            },
          },
        },
      });

      if (
        !session ||
        session.userId !== payload.sub ||
        session.revokedAt !== null ||
        session.expiresAt <= new Date() ||
        session.user.status !== UserStatus.ACTIVE
      ) {
        return null;
      }

      return {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        isPlatformAdmin: session.user.isPlatformAdmin,
      };
    } catch {
      return null;
    }
  }

  private async authenticateQrSocket(
    qrToken: string,
  ): Promise<SocketQrSessionData | null> {
    if (qrToken.length < 16) return null;

    const record = await this.prisma.tableQrToken.findUnique({
      where: { token: qrToken },
      select: {
        isActive: true,
        revokedAt: true,
        expiresAt: true,
        table: {
          select: {
            id: true,
            branchId: true,
            restaurantId: true,
            isActive: true,
            sessions: {
              where: {
                status: {
                  in: [
                    TableSessionStatus.OPEN,
                    TableSessionStatus.BILL_REQUESTED,
                  ],
                },
              },
              take: 1,
              select: { id: true },
            },
            branch: {
              select: {
                status: true,
                restaurant: { select: { status: true } },
              },
            },
          },
        },
      },
    });

    if (
      !record ||
      !record.isActive ||
      record.revokedAt !== null ||
      (record.expiresAt && record.expiresAt <= new Date()) ||
      !record.table.isActive ||
      record.table.branch.status !== BranchStatus.ACTIVE ||
      record.table.branch.restaurant.status === RestaurantStatus.SUSPENDED ||
      record.table.branch.restaurant.status === RestaurantStatus.CANCELLED
    ) {
      return null;
    }

    return {
      restaurantId: record.table.restaurantId,
      branchId: record.table.branchId,
      tableId: record.table.id,
      sessionId: record.table.sessions[0]?.id ?? null,
    };
  }

  private async canAccessBranchOrders(
    user: SocketUserData,
    branchId: string,
  ): Promise<boolean> {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, restaurantId: true },
    });
    if (!branch) return false;

    if (user.isPlatformAdmin) {
      return true;
    }

    const membership = await this.prisma.membership.findUnique({
      where: {
        restaurantId_userId: {
          restaurantId: branch.restaurantId,
          userId: user.id,
        },
      },
      select: {
        role: true,
        status: true,
        branchMemberships: {
          where: { branchId, isActive: true },
          select: { role: true },
        },
      },
    });

    if (!membership || membership.status !== MembershipStatus.ACTIVE) {
      return false;
    }

    const isTenantAdmin =
      membership.role === TenantRole.OWNER ||
      membership.role === TenantRole.RESTAURANT_ADMIN;

    const branchRole = isTenantAdmin
      ? null
      : (membership.branchMemberships[0]?.role ?? null);
    if (!isTenantAdmin && !branchRole) {
      return false;
    }

    const perms = resolveEffectivePermissions(membership.role, branchRole);
    return (
      perms.has(Permission.KITCHEN_READ) ||
      perms.has(Permission.ORDER_READ) ||
      perms.has(Permission.TABLE_READ)
    );
  }

  private extractJwtToken(client: AuthenticatedSocket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) {
      return authToken.replace(/^Bearer\s+/i, '').trim();
    }
    const header = client.handshake.headers?.authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      return header.slice(7).trim();
    }
    return null;
  }

  private branchRoom(branchId: string): string {
    return `branch:${branchId}`;
  }

  private sessionRoom(sessionId: string): string {
    return `session:${sessionId}`;
  }
}
