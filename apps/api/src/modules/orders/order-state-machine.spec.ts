import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  BRANCH_ROLE_PERMISSIONS,
  Permission,
} from '../../common/security/permissions.js';
import { BranchRole, OrderStatus } from '../../generated/prisma/enums.js';
import {
  assertOrderTransitionAuthorized,
  assertValidOrderTransition,
} from './order-state-machine.js';

describe('Order state machine', () => {
  it('permits valid forward kitchen and serving transitions', () => {
    expect(() =>
      assertValidOrderTransition(OrderStatus.PLACED, OrderStatus.ACCEPTED),
    ).not.toThrow();
    expect(() =>
      assertValidOrderTransition(OrderStatus.ACCEPTED, OrderStatus.PREPARING),
    ).not.toThrow();
    expect(() =>
      assertValidOrderTransition(OrderStatus.PREPARING, OrderStatus.READY),
    ).not.toThrow();
    expect(() =>
      assertValidOrderTransition(OrderStatus.READY, OrderStatus.SERVED),
    ).not.toThrow();
    expect(() =>
      assertValidOrderTransition(OrderStatus.SERVED, OrderStatus.COMPLETED),
    ).not.toThrow();
  });

  it('rejects skipping steps, backward transitions, or transitioning terminal orders', () => {
    expect(() =>
      assertValidOrderTransition(OrderStatus.PLACED, OrderStatus.READY),
    ).toThrow(BadRequestException);
    expect(() =>
      assertValidOrderTransition(OrderStatus.READY, OrderStatus.PREPARING),
    ).toThrow(BadRequestException);
    expect(() =>
      assertValidOrderTransition(OrderStatus.COMPLETED, OrderStatus.CANCELLED),
    ).toThrow(BadRequestException);
  });

  it('enforces role-based authorization on transitions', () => {
    const kitchenPerms = BRANCH_ROLE_PERMISSIONS[BranchRole.KITCHEN];
    const waiterPerms = BRANCH_ROLE_PERMISSIONS[BranchRole.WAITER];
    const cashierPerms = BRANCH_ROLE_PERMISSIONS[BranchRole.CASHIER];

    expect(() =>
      assertOrderTransitionAuthorized(OrderStatus.PREPARING, kitchenPerms),
    ).not.toThrow();
    expect(() =>
      assertOrderTransitionAuthorized(OrderStatus.CANCELLED, kitchenPerms),
    ).toThrow(ForbiddenException);
    expect(() =>
      assertOrderTransitionAuthorized(OrderStatus.SERVED, waiterPerms),
    ).not.toThrow();
    expect(() =>
      assertOrderTransitionAuthorized(OrderStatus.COMPLETED, cashierPerms),
    ).not.toThrow();
    expect(() =>
      assertOrderTransitionAuthorized(
        OrderStatus.READY,
        new Set<Permission>([Permission.ORDER_READ]),
      ),
    ).toThrow(ForbiddenException);
  });
});
