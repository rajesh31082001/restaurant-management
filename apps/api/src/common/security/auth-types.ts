import type { Request } from 'express';
import type { BranchRole, TenantRole } from '../../generated/prisma/enums.js';
import type { Permission } from './permissions.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  isPlatformAdmin: boolean;
  emailVerifiedAt: Date | null;
  sessionId: string;
}

export interface TenantContext {
  restaurantId: string;
  branchId?: string;
  allowedBranchIds?: string[];
  membershipId: string;
  tenantRole: TenantRole | null;
  branchRole: BranchRole | null;
  permissions: ReadonlySet<Permission>;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  tenantContext?: TenantContext;
}
