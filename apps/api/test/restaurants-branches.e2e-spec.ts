import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/bootstrap/configure-app.js';
import { PasswordHasher } from '../src/common/security/password-hasher.service.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthEmailService } from '../src/modules/auth/auth-email.service.js';
import { BranchRole, BranchStatus } from '../src/generated/prisma/enums.js';

describe('Phase 3 Restaurant & Branch Management (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let authEmailService: AuthEmailService;

  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  const ownerAEmail = `p3-owner-a-${runId}@example.com`;
  const ownerBEmail = `p3-owner-b-${runId}@example.com`;
  const managerEmail = `p3-mgr-${runId}@example.com`;
  const revokedInviteEmail = `p3-revoked-${runId}@example.com`;

  let ownerAToken: string;
  let ownerBToken: string;
  let restaurantAId: string;
  let restaurantA2Id: string;
  let restaurantBId: string;
  let branchA1Id: string;
  let branchA2Id: string;

  let managerToken: string;
  let managerMembershipId: string;

  const sentInvitationTokens = new Map<string, string>();

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PasswordHasher)
      .useValue(
        new PasswordHasher({ memoryCost: 1024, timeCost: 1, parallelism: 1 }),
      )
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    authEmailService = app.get(AuthEmailService);

    vi.spyOn(authEmailService, 'sendStaffInvitation').mockImplementation(
      async (email, _restaurantName, token) => {
        sentInvitationTokens.set(email, token);
      },
    );
  });

  afterAll(async () => {
    if (createdRestaurantIds.length > 0) {
      await prisma.staffInvitation.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.branchMembership.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.membership.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.branch.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.restaurant.deleteMany({
        where: { id: { in: createdRestaurantIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await app.close();
  });

  it('manages restaurant profile, legal GSTIN, logo, settings, and multi-restaurant creation', async () => {
    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Owner A',
        email: ownerAEmail,
        password: 'OwnerAPassword#123',
        restaurantName: `Tandoor House ${runId}`,
        branchName: 'Salt Lake',
        branchCode: 'KOL-SL',
      })
      .expect(201);

    ownerAToken = regA.body.tokens.accessToken;
    restaurantAId = regA.body.restaurant.id;
    branchA1Id = regA.body.branch.id;
    createdUserIds.push(regA.body.user.id);
    createdRestaurantIds.push(restaurantAId);

    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Owner B',
        email: ownerBEmail,
        password: 'OwnerBPassword#123',
        restaurantName: `Coastal Spice ${runId}`,
        branchName: 'Bandra',
        branchCode: 'MUM-BAN',
      })
      .expect(201);

    ownerBToken = regB.body.tokens.accessToken;
    restaurantBId = regB.body.restaurant.id;
    createdUserIds.push(regB.body.user.id);
    createdRestaurantIds.push(restaurantBId);

    // Owner A creates a second restaurant via authenticated POST /restaurants
    const createA2 = await request(app.getHttpServer())
      .post('/api/v1/restaurants')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: `Tandoor Express ${runId}`,
        legalName: 'Tandoor Hospitality Pvt Ltd',
        gstin: '19AABCU9603R1ZM',
        logoUrl: 'https://cdn.example.com/tandoor-express.png',
        timezone: 'Asia/Kolkata',
      })
      .expect(201);

    restaurantA2Id = createA2.body.id;
    createdRestaurantIds.push(restaurantA2Id);

    // Owner A lists own restaurants and sees 2 (isolated from Owner B's restaurant)
    const listA = await request(app.getHttpServer())
      .get('/api/v1/restaurants')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
    expect(listA.body).toHaveLength(2);

    // Invalid GSTIN is rejected
    await request(app.getHttpServer())
      .patch(`/api/v1/restaurants/${restaurantAId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ gstin: 'INVALID_GSTIN' })
      .expect(400);

    // Valid update updates profile, GSTIN, logo, and settings
    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/restaurants/${restaurantAId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        legalName: 'Tandoor House Foods LLP',
        gstin: '19AABCU9603R1ZM',
        logoUrl: 'https://cdn.example.com/tandoor-house.png',
        settings: {
          taxInclusivePrices: true,
          allowCashPayments: true,
        },
      })
      .expect(200);

    expect(updated.body.legalName).toBe('Tandoor House Foods LLP');
    expect(updated.body.gstin).toBe('19AABCU9603R1ZM');
    expect(updated.body.logoUrl).toBe(
      'https://cdn.example.com/tandoor-house.png',
    );
    expect(updated.body.settings.taxInclusivePrices).toBe(true);

    // Cross-tenant update blocked
    await request(app.getHttpServer())
      .patch(`/api/v1/restaurants/${restaurantBId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Hijacked' })
      .expect(403);
  });

  it('creates, edits, validates timezone & operating hours, and activates/deactivates branches', async () => {
    // Rejects invalid timezone
    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/branches`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Bad TZ Branch',
        code: 'BAD-TZ',
        timezone: 'Mars/Olympus',
      })
      .expect(400);

    // Creates second branch with address & operating hours
    const createdBranch = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/branches`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Park Street',
        code: 'KOL-PARK',
        email: 'park@tandoor.in',
        phone: '+919800000001',
        addressLine1: '42 Park Street',
        city: 'Kolkata',
        state: 'West Bengal',
        postalCode: '700016',
        timezone: 'Asia/Kolkata',
        operatingHours: [
          { dayOfWeek: 0, isClosed: true },
          {
            dayOfWeek: 1,
            isClosed: false,
            openTime: '11:00',
            closeTime: '23:00',
          },
        ],
      })
      .expect(201);

    branchA2Id = createdBranch.body.id;
    expect(createdBranch.body.code).toBe('KOL-PARK');
    expect(createdBranch.body.operatingHours).toHaveLength(2);

    // Duplicate branch code in same restaurant returns 409 Conflict
    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/branches`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Park Street Dup',
        code: 'KOL-PARK',
      })
      .expect(409);

    // Same code in Restaurant B is allowed (per-restaurant unique constraint)
    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantBId}/branches`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({
        name: 'Bandra Annex',
        code: 'KOL-PARK',
      })
      .expect(201);

    // Deactivate and reactivate branch
    const deactivated = await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA2Id}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: BranchStatus.INACTIVE })
      .expect(200);
    expect(deactivated.body.status).toBe(BranchStatus.INACTIVE);

    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA2Id}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: BranchStatus.ACTIVE })
      .expect(200);
  });

  it('supports staff invitations, branch-manager isolation, RBAC role catalog, and assignment deactivation', async () => {
    // Owner invites managerEmail to branchA1Id ONLY
    const inviteRes = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/invitations`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: managerEmail,
        branchAssignments: [
          { branchId: branchA1Id, role: BranchRole.BRANCH_MANAGER },
        ],
      })
      .expect(201);

    expect(inviteRes.body.tokenHash).toBeUndefined();
    const inviteToken = sentInvitationTokens.get(managerEmail);
    expect(inviteToken).toBeTypeOf('string');

    // Also create and revoke a second invitation
    const revokedInvite = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/invitations`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: revokedInviteEmail,
        branchAssignments: [{ branchId: branchA1Id, role: BranchRole.WAITER }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .delete(
        `/api/v1/restaurants/${restaurantAId}/invitations/${revokedInvite.body.id}`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(204);

    const revokedToken = sentInvitationTokens.get(revokedInviteEmail)!;
    await request(app.getHttpServer())
      .post('/api/v1/auth/accept-invitation')
      .send({
        token: revokedToken,
        name: 'Revoked User',
        password: 'Password#123',
      })
      .expect(400);

    // Manager accepts invitation and creates account
    const accepted = await request(app.getHttpServer())
      .post('/api/v1/auth/accept-invitation')
      .send({
        token: inviteToken,
        name: 'Branch Manager One',
        password: 'ManagerPassword#123',
      })
      .expect(201);

    createdUserIds.push(accepted.body.user.id);
    managerToken = accepted.body.tokens.accessToken;
    managerMembershipId = accepted.body.membership.id;

    // Manager lists restaurant branches -> sees ONLY branchA1Id
    const mgrBranches = await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/branches`)
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(200);
    expect(mgrBranches.body).toHaveLength(1);
    expect(mgrBranches.body[0].id).toBe(branchA1Id);

    // Manager can read and update assigned branchA1Id
    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA1Id}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ city: 'Kolkata', phone: '+919800000099' })
      .expect(200);

    // Manager is blocked from unassigned branchA2Id and from creating new branches
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA2Id}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/branches`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ name: 'Unauthorized Branch', code: 'NOPE' })
      .expect(403);

    // RBAC roles catalog endpoint
    const rbacRes = await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/rbac/roles`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
    expect(rbacRes.body.tenantRoles.OWNER).toContain('restaurant:delete');
    expect(rbacRes.body.branchRoles.BRANCH_MANAGER).toContain('branch:update');

    // Deactivating branch assignment immediately revokes manager access to branchA1Id
    await request(app.getHttpServer())
      .delete(
        `/api/v1/restaurants/${restaurantAId}/memberships/${managerMembershipId}/branches/${branchA1Id}`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(403);
  });

  it('allows owner to directly provision a Branch Admin and shared Waiter login credential', async () => {
    const branchAdminEmail = `p3-direct-mgr-${runId}@example.com`;
    const sharedWaiterEmail = `p3-waiter-team-${runId}@example.com`;

    const branchAdminRes = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/staff`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Direct Branch Admin',
        email: branchAdminEmail,
        password: 'BranchAdmin#123',
        branchAssignments: [
          { branchId: branchA1Id, role: BranchRole.BRANCH_MANAGER },
        ],
      })
      .expect(201);

    createdUserIds.push(branchAdminRes.body.user.id);
    expect(branchAdminRes.body.user.passwordHash).toBeUndefined();
    expect(branchAdminRes.body.branchMemberships[0].role).toBe(
      BranchRole.BRANCH_MANAGER,
    );

    const waiterRes = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/staff`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Shared Waiter Credential',
        email: sharedWaiterEmail,
        password: 'WaiterPass#123',
        branchAssignments: [{ branchId: branchA1Id, role: BranchRole.WAITER }],
      })
      .expect(201);

    createdUserIds.push(waiterRes.body.user.id);

    // Duplicate email rejected
    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/staff`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Duplicate',
        email: sharedWaiterEmail,
        password: 'WaiterPass#123',
        branchAssignments: [{ branchId: branchA1Id, role: BranchRole.WAITER }],
      })
      .expect(409);

    // Both created accounts can sign in immediately and resolve their branch permissions
    const mgrLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: branchAdminEmail, password: 'BranchAdmin#123' })
      .expect(200);

    const mgrCtx = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/context`)
      .set('Authorization', `Bearer ${mgrLogin.body.tokens.accessToken}`)
      .expect(200);
    expect(mgrCtx.body.branchRole).toBe(BranchRole.BRANCH_MANAGER);
    expect(mgrCtx.body.permissions).toContain('menu:manage');
    expect(mgrCtx.body.permissions).toContain('table:manage');

    // Concurrent multi-device login on single waiter credential works independently
    const waiterLogin1 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: sharedWaiterEmail, password: 'WaiterPass#123' })
      .expect(200);
    const waiterLogin2 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: sharedWaiterEmail, password: 'WaiterPass#123' })
      .expect(200);

    const waiterCtx = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/context`)
      .set('Authorization', `Bearer ${waiterLogin1.body.tokens.accessToken}`)
      .expect(200);
    expect(waiterCtx.body.branchRole).toBe(BranchRole.WAITER);
    expect(waiterCtx.body.permissions).toContain('order:create');

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/context`)
      .set('Authorization', `Bearer ${waiterLogin2.body.tokens.accessToken}`)
      .expect(200);

    // Branch location & geofence settings can be saved and read back
    const geoUpdated = await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA1Id}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        latitude: 22.5726,
        longitude: 88.3639,
        dineInMaxDistanceMeters: 120,
        deliveryMaxDistanceKm: 6.5,
        allowDeliveryOrders: true,
      })
      .expect(200);

    expect(Number(geoUpdated.body.latitude)).toBeCloseTo(22.5726, 4);
    expect(Number(geoUpdated.body.longitude)).toBeCloseTo(88.3639, 4);
    expect(geoUpdated.body.dineInMaxDistanceMeters).toBe(120);
    expect(Number(geoUpdated.body.deliveryMaxDistanceKm)).toBeCloseTo(6.5, 2);
    expect(geoUpdated.body.allowDeliveryOrders).toBe(true);

    // Staff removal revokes membership and blocks branch/restaurant access
    await request(app.getHttpServer())
      .delete(`/api/v1/restaurants/${restaurantAId}/memberships/${waiterRes.body.id}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/context`)
      .set('Authorization', `Bearer ${waiterLogin1.body.tokens.accessToken}`)
      .expect(403);

    const teamAfterRemoval = await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/memberships`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
    expect(
      teamAfterRemoval.body.some((m: { id: string }) => m.id === waiterRes.body.id),
    ).toBe(false);

    // Cannot remove own / last active owner membership
    const ownerMembership = teamAfterRemoval.body.find(
      (m: { role: string }) => m.role === 'OWNER',
    );
    await request(app.getHttpServer())
      .delete(
        `/api/v1/restaurants/${restaurantAId}/memberships/${ownerMembership.id}`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(400);
  });
});
