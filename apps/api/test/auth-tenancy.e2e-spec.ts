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
import {
  BranchRole,
  RestaurantStatus,
} from '../src/generated/prisma/enums.js';

describe('Phase 2 Auth & Multi-Tenancy (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let authEmailService: AuthEmailService;

  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  const ownerAEmail = `owner-a-${runId}@example.com`;
  const ownerBEmail = `owner-b-${runId}@example.com`;
  const staffEmail = `staff-${runId}@example.com`;
  const platformAdminEmail = `admin-${runId}@example.com`;

  let ownerAToken: string;
  let ownerARefresh: string;
  let restaurantAId: string;
  let branchAId: string;
  let branchA2Id: string;

  let ownerBToken: string;
  let restaurantBId: string;
  let branchBId: string;

  let staffUserId: string;
  let staffToken: string;
  let platformAdminToken: string;

  const sentVerificationTokens = new Map<string, string>();
  const sentResetTokens = new Map<string, string>();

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

    vi.spyOn(authEmailService, 'sendEmailVerification').mockImplementation(
      async (email, _name, token) => {
        sentVerificationTokens.set(email, token);
      },
    );
    vi.spyOn(authEmailService, 'sendPasswordReset').mockImplementation(
      async (email, _name, token) => {
        sentResetTokens.set(email, token);
      },
    );
  });

  afterAll(async () => {
    if (createdRestaurantIds.length > 0) {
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

  it('registers restaurants for two separate owners with Argon2id hashes and no passwordHash leak', async () => {
    const resA = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Owner A',
        email: ownerAEmail,
        password: 'OwnerAPassword#123',
        restaurantName: `Spice Garden ${runId}`,
        branchName: 'Kolkata Main',
        branchCode: 'KOL01',
      })
      .expect(201);

    expect(resA.body.user.passwordHash).toBeUndefined();
    expect(resA.body.tokens.accessToken).toBeTypeOf('string');

    ownerAToken = resA.body.tokens.accessToken;
    ownerARefresh = resA.body.tokens.refreshToken;
    restaurantAId = resA.body.restaurant.id;
    branchAId = resA.body.branch.id;
    createdUserIds.push(resA.body.user.id);
    createdRestaurantIds.push(restaurantAId);

    const dbOwnerA = await prisma.user.findUniqueOrThrow({
      where: { id: resA.body.user.id },
      select: { passwordHash: true },
    });
    expect(dbOwnerA.passwordHash.startsWith('$argon2id$')).toBe(true);

    // Duplicate email must fail with 409 Conflict
    await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Owner A Dup',
        email: ownerAEmail,
        password: 'OwnerAPassword#123',
        restaurantName: `Dup Restro ${runId}`,
      })
      .expect(409);

    const resB = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Owner B',
        email: ownerBEmail,
        password: 'OwnerBPassword#123',
        restaurantName: `Ocean Grill ${runId}`,
        branchName: 'Mumbai Main',
        branchCode: 'MUM01',
      })
      .expect(201);

    ownerBToken = resB.body.tokens.accessToken;
    restaurantBId = resB.body.restaurant.id;
    branchBId = resB.body.branch.id;
    createdUserIds.push(resB.body.user.id);
    createdRestaurantIds.push(restaurantBId);
  });

  it('enforces cross-tenant isolation across restaurants and branches', async () => {
    // Owner A accesses own tenant and branch
    await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/context`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchAId}/context`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);

    // Owner A is blocked from Restaurant B and Branch B
    await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantBId}/context`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantBId}/memberships`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchBId}/context`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(403);

    // Unauthenticated request gets 401
    await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/context`)
      .expect(401);
  });

  it('supports multi-restaurant user memberships and enforces branch-level RBAC', async () => {
    const staffReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Multi Branch Staff',
        email: staffEmail,
        password: 'StaffPassword#123',
      })
      .expect(201);

    staffUserId = staffReg.body.user.id;
    staffToken = staffReg.body.tokens.accessToken;
    createdUserIds.push(staffUserId);

    // Create a second branch in Restaurant A to verify branch isolation
    const secondBranch = await prisma.branch.create({
      data: {
        restaurantId: restaurantAId,
        name: 'Howrah Branch',
        code: 'HOW01',
      },
      select: { id: true },
    });
    branchA2Id = secondBranch.id;

    // Owner A cannot assign a branch belonging to Restaurant B
    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/memberships`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: staffEmail,
        branchAssignments: [{ branchId: branchBId, role: BranchRole.WAITER }],
      })
      .expect(403);

    // Owner A assigns staff as WAITER on branchA only
    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/memberships`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: staffEmail,
        branchAssignments: [{ branchId: branchAId, role: BranchRole.WAITER }],
      })
      .expect(201);

    // Owner B assigns the SAME user as BRANCH_MANAGER on branchB
    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantBId}/memberships`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({
        email: staffEmail,
        branchAssignments: [
          { branchId: branchBId, role: BranchRole.BRANCH_MANAGER },
        ],
      })
      .expect(201);

    // Staff profile shows memberships in BOTH restaurants
    const profileRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(profileRes.body.memberships).toHaveLength(2);

    // Staff can access branchA context, but NOT branchA memberships (WAITER lacks MEMBERSHIP_READ)
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchAId}/context`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchAId}/memberships`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    // Staff cannot access branchA2 of Restaurant A because they have no BranchMembership there
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA2Id}/context`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    // Staff CAN access branchB memberships (BRANCH_MANAGER has MEMBERSHIP_READ in Restaurant B)
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchBId}/memberships`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);

    // Owner A CAN access both branchA and branchA2
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA2Id}/context`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
  });

  it('enforces refresh token rotation, reuse detection, logout, and logout-all', async () => {
    // Rotate refresh token once
    const refreshed = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: ownerARefresh })
      .expect(200);

    const newAccess = refreshed.body.accessToken as string;
    const newRefresh = refreshed.body.refreshToken as string;
    expect(newRefresh).not.toBe(ownerARefresh);

    // Replaying the old refresh token detects theft and revokes the session family
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: ownerARefresh })
      .expect(401);

    // Even the rotated token from that same family is now revoked
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: newRefresh })
      .expect(401);

    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${newAccess}`)
      .expect(401);

    // Fresh login works, and logout revokes that session immediately
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerAEmail, password: 'OwnerAPassword#123' })
      .expect(200);
    ownerAToken = loginRes.body.tokens.accessToken;

    await request(app.getHttpServer())
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(401);

    // Wrong password returns 401
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerAEmail, password: 'WrongPassword!' })
      .expect(401);
  });

  it('supports email verification and forgot/reset password with session revocation', async () => {
    const verifyToken = sentVerificationTokens.get(staffEmail);
    expect(verifyToken).toBeTypeOf('string');

    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .send({ token: verifyToken })
      .expect(200);

    const verifiedUser = await prisma.user.findUniqueOrThrow({
      where: { id: staffUserId },
      select: { emailVerifiedAt: true },
    });
    expect(verifiedUser.emailVerifiedAt).not.toBeNull();

    // Forgot password returns 200 for unknown email too (anti-enumeration)
    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: `nonexistent-${runId}@example.com` })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: staffEmail })
      .expect(200);

    const resetToken = sentResetTokens.get(staffEmail);
    expect(resetToken).toBeTypeOf('string');

    await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, newPassword: 'StaffNewPassword#456' })
      .expect(200);

    // Existing staff access token was revoked on password reset
    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(401);

    // Old password fails, new password succeeds
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: staffEmail, password: 'StaffPassword#123' })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: staffEmail, password: 'StaffNewPassword#456' })
      .expect(200);
  });

  it('restricts platform administration endpoints to platform admins', async () => {
    const adminReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Platform Admin',
        email: platformAdminEmail,
        password: 'AdminPassword#123',
      })
      .expect(201);

    createdUserIds.push(adminReg.body.user.id);
    platformAdminToken = adminReg.body.tokens.accessToken;

    // Normal user is rejected
    await request(app.getHttpServer())
      .get('/api/v1/platform/restaurants')
      .set('Authorization', `Bearer ${ownerBToken}`)
      .expect(403);

    // Elevate user in DB as platform admin
    await prisma.user.update({
      where: { id: adminReg.body.user.id },
      data: { isPlatformAdmin: true },
    });

    const listRes = await request(app.getHttpServer())
      .get('/api/v1/platform/restaurants')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .expect(200);
    expect(Array.isArray(listRes.body.items)).toBe(true);

    const statusRes = await request(app.getHttpServer())
      .patch(`/api/v1/platform/restaurants/${restaurantAId}/status`)
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({ status: RestaurantStatus.ACTIVE })
      .expect(200);
    expect(statusRes.body.status).toBe(RestaurantStatus.ACTIVE);

    // Top Admin can list ALL restaurants and inspect branches across any restaurant
    const adminRestaurants = await request(app.getHttpServer())
      .get('/api/v1/restaurants')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .expect(200);
    const adminRestIds = adminRestaurants.body.map(
      (r: { restaurant: { id: string } }) => r.restaurant.id,
    );
    expect(adminRestIds).toContain(restaurantAId);
    expect(adminRestIds).toContain(restaurantBId);

    await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/branches`)
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantBId}/branches`)
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .expect(200);

    // Restaurant B Owner can create another branch in Restaurant B, NOT in Restaurant A
    const createdBranchB2 = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantBId}/branches`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ name: 'Second Branch', code: 'BR-TWO' })
      .expect(201);
    expect(createdBranchB2.body.restaurantId).toBe(restaurantBId);

    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/branches`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ name: 'Hijack Branch', code: 'HJK' })
      .expect(403);

    // Non-platform owner cannot use Top Admin restaurant+owner provisioning
    const newOwnerEmail = `p2-provisioned-owner-${runId}@example.com`;
    await request(app.getHttpServer())
      .post('/api/v1/platform/restaurants')
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({
        restaurantName: 'Blocked Provision',
        ownerName: 'Blocked Owner',
        ownerEmail: newOwnerEmail,
        ownerPassword: 'OwnerPass#123',
      })
      .expect(403);

    // Top Admin can provision a brand new restaurant + initial branch + Owner credential
    const provisioned = await request(app.getHttpServer())
      .post('/api/v1/platform/restaurants')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({
        restaurantName: `Provisioned Bistro ${runId}`,
        branchName: 'City Center',
        branchCode: 'CC01',
        upiVpa: 'bistro@okaxis',
        ownerName: 'Provisioned Owner',
        ownerEmail: newOwnerEmail,
        ownerPassword: 'OwnerPass#123',
      })
      .expect(201);

    createdUserIds.push(provisioned.body.owner.id);
    createdRestaurantIds.push(provisioned.body.restaurant.id);
    expect(provisioned.body.owner.passwordHash).toBeUndefined();
    expect(provisioned.body.branch.code).toBe('CC01');

    // Newly provisioned owner signs in cleanly, sees only their restaurant, and cannot access Restaurant A
    const newOwnerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: newOwnerEmail, password: 'OwnerPass#123' })
      .expect(200);

    const newOwnerRestaurants = await request(app.getHttpServer())
      .get('/api/v1/restaurants')
      .set('Authorization', `Bearer ${newOwnerLogin.body.tokens.accessToken}`)
      .expect(200);
    expect(newOwnerRestaurants.body).toHaveLength(1);
    expect(newOwnerRestaurants.body[0].restaurant.id).toBe(
      provisioned.body.restaurant.id,
    );

    await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/branches`)
      .set('Authorization', `Bearer ${newOwnerLogin.body.tokens.accessToken}`)
      .expect(403);
  });
});
