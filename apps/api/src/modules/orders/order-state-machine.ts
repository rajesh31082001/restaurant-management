import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Permission } from '../../common/security/permissions.js';
import { OrderStatus } from '../../generated/prisma/enums.js';

export const ALLOWED_ORDER_TRANSITIONS: Record<
  OrderStatus,
  readonly OrderStatus[]
> = {
  [OrderStatus.PLACED]: [
    OrderStatus.ACCEPTED,
    OrderStatus.REJECTED,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.ACCEPTED]: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
  [OrderStatus.PREPARING]: [OrderStatus.READY, OrderStatus.CANCELLED],
  [OrderStatus.READY]: [OrderStatus.SERVED],
  [OrderStatus.SERVED]: [OrderStatus.COMPLETED],
  [OrderStatus.COMPLETED]: [],
  [OrderStatus.CANCELLED]: [],
  [OrderStatus.REJECTED]: [],
};

export function assertValidOrderTransition(
  from: OrderStatus,
  to: OrderStatus,
): void {
  if (from === to) {
    throw new BadRequestException(`Order is already in ${to} status`);
  }
  const allowed = ALLOWED_ORDER_TRANSITIONS[from] ?? [];
  if (!allowed.includes(to)) {
    throw new BadRequestException(
      `Invalid order status transition from ${from} to ${to}`,
    );
  }
}

export function assertOrderTransitionAuthorized(
  to: OrderStatus,
  permissions: ReadonlySet<Permission>,
): void {
  if (
    to === OrderStatus.ACCEPTED ||
    to === OrderStatus.REJECTED ||
    to === OrderStatus.PREPARING ||
    to === OrderStatus.READY
  ) {
    if (
      !permissions.has(Permission.KITCHEN_UPDATE) &&
      !permissions.has(Permission.ORDER_MANAGE)
    ) {
      throw new ForbiddenException(
        `Insufficient permissions to transition order to ${to}`,
      );
    }
    return;
  }

  if (to === OrderStatus.SERVED || to === OrderStatus.CANCELLED) {
    if (!permissions.has(Permission.ORDER_MANAGE)) {
      throw new ForbiddenException(
        `Insufficient permissions to transition order to ${to}`,
      );
    }
    return;
  }

  if (to === OrderStatus.COMPLETED) {
    if (
      !permissions.has(Permission.ORDER_MANAGE) &&
      !permissions.has(Permission.BILLING_MANAGE)
    ) {
      throw new ForbiddenException(
        `Insufficient permissions to transition order to ${to}`,
      );
    }
  }
}
