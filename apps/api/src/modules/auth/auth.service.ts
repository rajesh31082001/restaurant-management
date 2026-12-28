import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import {
  AuthTokenType,
  BranchStatus,
  MembershipStatus,
  Prisma,
  RestaurantStatus,
  TenantRole,
  UserStatus,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import { PasswordHasher } from '../../common/security/password-hasher.service.js';
import { generateDeliveryToken } from '../../common/tokens/delivery-token.js';
import { AuditService } from '../audit/audit.service.js';
import { USER_SAFE_SELECT } from '../users/users.service.js';
import { AuthEmailService } from './auth-email.service.js';
import { parseDurationToMs, slugifyRestaurantName } from './auth.utils.js';
import type {
  ForgotPasswordDto,
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
  RegisterRestaurantDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/auth.dto.js';

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export interface RefreshTokenPayload {
  sub: string;
  sid: string;
  fid: string;
  jti: string;
  type: 'refresh';
}

export interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  sessionId: string;
}

@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly accessExpiresIn: string;
  private readonly refreshExpiresIn: string;
  private readonly refreshTtlMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly passwordHasher: PasswordHasher,
    private readonly auditService: AuditService,
    private readonly authEmailService: AuthEmailService,
  ) {
    this.accessSecret = this.config.getOrThrow<string>('JWT_ACCESS_SECRET');
    this.refreshSecret = this.config.getOrThrow<string>('JWT_REFRESH_SECRET');
    this.accessExpiresIn =
      this.config.get<string>('JWT_ACCESS_EXPIRES_IN') ?? '15m';
    this.refreshExpiresIn =
      this.config.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '7d';
    this.refreshTtlMs = parseDurationToMs(
      this.refreshExpiresIn,
      7 * 24 * 60 * 60 * 1000,
    );
  }

  async register(dto: RegisterDto, meta: RequestMeta) {
    const email = this.normalizeEmail(dto.email);
    const passwordHash = await this.passwordHasher.hash(dto.password);

    let created: {
      user: {
        id: string;
        name: string;
        email: string;
        phone: string | null;
        isPlatformAdmin: boolean;
        status: UserStatus;
        emailVerifiedAt: Date | null;
        phoneVerifiedAt: Date | null;
        lastLoginAt: Date | null;
        createdAt: Date;
        updatedAt: Date;
      };
      tokens: AuthTokensResponse;
      verificationToken: string;
    };

    try {
      created = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            name: dto.name.trim(),
            email,
            phone: dto.phone?.trim() || null,
            passwordHash,
            status: UserStatus.ACTIVE,
          },
          select: USER_SAFE_SELECT,
        });

        const tokens = await this.issueSessionTx(tx, user.id, meta);
        const verificationToken = await this.createAuthTokenTx(
          tx,
          user.id,
          AuthTokenType.EMAIL_VERIFICATION,
          24 * 60 * 60 * 1000,
        );

        await this.auditService.record(
          {
            actorUserId: user.id,
            action: 'AUTH_USER_REGISTERED',
            entityType: 'User',
            entityId: user.id,
            ipAddress: meta.ipAddress,
          },
          tx,
        );

        return { user, tokens, verificationToken };
      });
    } catch (error) {
      this.handlePrismaUniqueError(error, 'Email is already registered');
    }

    await this.authEmailService.sendEmailVerification(
      created.user.email,
      created.user.name,
      created.verificationToken,
    );

    return {
      user: created.user,
      tokens: created.tokens,
    };
  }

  async registerRestaurant(dto: RegisterRestaurantDto, meta: RequestMeta) {
    const email = this.normalizeEmail(dto.email);
    const passwordHash = await this.passwordHasher.hash(dto.password);
    const slug = dto.restaurantSlug?.trim().toLowerCase() ||
      `${slugifyRestaurantName(dto.restaurantName)}-${randomBytes(3).toString('hex')}`;

    let result: {
      user: {
        id: string;
        name: string;
        email: string;
        phone: string | null;
        isPlatformAdmin: boolean;
        status: UserStatus;
        emailVerifiedAt: Date | null;
        phoneVerifiedAt: Date | null;
        lastLoginAt: Date | null;
        createdAt: Date;
        updatedAt: Date;
      };
      restaurant: {
        id: string;
        name: string;
        legalName: string | null;
        slug: string;
        status: RestaurantStatus;
      };
      branch: {
        id: string;
        name: string;
        code: string;
        timezone: string;
        status: BranchStatus;
      };
      tokens: AuthTokensResponse;
      verificationToken: string;
    };

    try {
      result = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            name: dto.name.trim(),
            email,
            phone: dto.phone?.trim() || null,
            passwordHash,
            status: UserStatus.ACTIVE,
          },
          select: USER_SAFE_SELECT,
        });

        const timezone = dto.timezone?.trim() || 'Asia/Kolkata';

        const restaurant = await tx.restaurant.create({
          data: {
            name: dto.restaurantName.trim(),
            legalName: dto.legalName?.trim() || null,
            slug,
            email,
            phone: dto.phone?.trim() || null,
            gstin: dto.gstin?.trim().toUpperCase() || null,
            status: RestaurantStatus.PENDING,
          },
          select: {
            id: true,
            name: true,
            legalName: true,
            slug: true,
            status: true,
          },
        });

        await tx.restaurantSettings.create({
          data: {
            restaurantId: restaurant.id,
            timezone,
          },
        });

        const branch = await tx.branch.create({
          data: {
            restaurantId: restaurant.id,
            name: dto.branchName?.trim() || 'Main Branch',
            code: dto.branchCode?.trim().toUpperCase() || 'MAIN',
            timezone,
            deliveryToken: generateDeliveryToken(),
            status: BranchStatus.ACTIVE,
          },
          select: {
            id: true,
            name: true,
            code: true,
            timezone: true,
            status: true,
          },
        });

        await tx.membership.create({
          data: {
            restaurantId: restaurant.id,
            userId: user.id,
            role: TenantRole.OWNER,
            status: MembershipStatus.ACTIVE,
            joinedAt: new Date(),
          },
        });

        const tokens = await this.issueSessionTx(tx, user.id, meta);
        const verificationToken = await this.createAuthTokenTx(
          tx,
          user.id,
          AuthTokenType.EMAIL_VERIFICATION,
          24 * 60 * 60 * 1000,
        );

        await this.auditService.record(
          {
            restaurantId: restaurant.id,
            branchId: branch.id,
            actorUserId: user.id,
            action: 'AUTH_RESTAURANT_REGISTERED',
            entityType: 'Restaurant',
            entityId: restaurant.id,
            metadata: { slug: restaurant.slug, branchCode: branch.code },
            ipAddress: meta.ipAddress,
          },
          tx,
        );

        return { user, restaurant, branch, tokens, verificationToken };
      });
    } catch (error) {
      this.handlePrismaUniqueError(
        error,
        'Email or restaurant slug is already in use',
      );
    }

    await this.authEmailService.sendEmailVerification(
      result.user.email,
      result.user.name,
      result.verificationToken,
    );

    return {
      user: result.user,
      restaurant: result.restaurant,
      branch: result.branch,
      tokens: result.tokens,
    };
  }

  async login(dto: LoginDto, meta: RequestMeta) {
    const email = this.normalizeEmail(dto.email);
    const found = await this.prisma.user.findUnique({
      where: { email },
      select: {
        ...USER_SAFE_SELECT,
        passwordHash: true,
      },
    });

    const passwordValid = await this.passwordHasher.verify(
      dto.password,
      found?.passwordHash,
    );

    if (!found || !passwordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (found.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('Account is inactive or blocked');
    }

    const upgradedHash = this.passwordHasher.needsRehash(found.passwordHash)
      ? await this.passwordHasher.hash(dto.password)
      : undefined;

    const { passwordHash: _ignoredHash, ...safeUser } = found;

    const tokens = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: found.id },
        data: {
          lastLoginAt: new Date(),
          ...(upgradedHash ? { passwordHash: upgradedHash } : {}),
        },
      });

      const issued = await this.issueSessionTx(tx, found.id, meta);

      await this.auditService.record(
        {
          actorUserId: found.id,
          action: 'AUTH_LOGIN',
          entityType: 'AuthSession',
          entityId: issued.sessionId,
          ipAddress: meta.ipAddress,
        },
        tx,
      );

      return issued;
    });

    return {
      user: {
        ...safeUser,
        lastLoginAt: new Date(),
      },
      tokens,
    };
  }

  async refresh(
    dto: RefreshTokenDto,
    meta: RequestMeta,
  ): Promise<AuthTokensResponse> {
    let payload: RefreshTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(
        dto.refreshToken,
        { secret: this.refreshSecret },
      );
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh' || !payload.sub || !payload.sid) {
      throw new UnauthorizedException('Invalid refresh token payload');
    }

    const presentedHash = this.hashToken(dto.refreshToken);

    const session = await this.prisma.authSession.findUnique({
      where: { refreshTokenHash: presentedHash },
      select: {
        id: true,
        userId: true,
        familyId: true,
        revokedAt: true,
        replacedBySessionId: true,
        expiresAt: true,
        user: {
          select: {
            id: true,
            status: true,
          },
        },
      },
    });

    if (!session || session.userId !== payload.sub) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (session.revokedAt !== null || session.replacedBySessionId !== null) {
      await this.revokeSessionFamily(
        session.familyId,
        session.userId,
        meta.ipAddress,
      );
      throw new UnauthorizedException(
        'Refresh token reuse detected; session family revoked',
      );
    }

    if (
      session.expiresAt <= new Date() ||
      session.user.status !== UserStatus.ACTIVE
    ) {
      throw new UnauthorizedException('Refresh token has expired or user inactive');
    }

    const newSessionId = randomUUID();
    const { refreshToken: nextRefreshToken, refreshTokenHash: nextHash } =
      await this.signRefreshToken(session.userId, newSessionId, session.familyId);
    const nextAccessToken = await this.signAccessToken(
      session.userId,
      newSessionId,
    );

    const rotated = await this.prisma.$transaction(async (tx) => {
      const claimResult = await tx.authSession.updateMany({
        where: {
          id: session.id,
          revokedAt: null,
          replacedBySessionId: null,
        },
        data: {
          revokedAt: new Date(),
          lastUsedAt: new Date(),
          replacedBySessionId: newSessionId,
        },
      });

      if (claimResult.count !== 1) {
        return false;
      }

      await tx.authSession.create({
        data: {
          id: newSessionId,
          userId: session.userId,
          familyId: session.familyId,
          refreshTokenHash: nextHash,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent?.slice(0, 500) ?? null,
          expiresAt: new Date(Date.now() + this.refreshTtlMs),
        },
      });

      await this.auditService.record(
        {
          actorUserId: session.userId,
          action: 'AUTH_TOKEN_REFRESHED',
          entityType: 'AuthSession',
          entityId: newSessionId,
          ipAddress: meta.ipAddress,
        },
        tx,
      );

      return true;
    });

    if (!rotated) {
      await this.revokeSessionFamily(
        session.familyId,
        session.userId,
        meta.ipAddress,
      );
      throw new UnauthorizedException(
        'Refresh token reuse detected; session family revoked',
      );
    }

    return {
      accessToken: nextAccessToken,
      refreshToken: nextRefreshToken,
      tokenType: 'Bearer',
      expiresIn: this.accessExpiresIn,
      sessionId: newSessionId,
    };
  }

  async logout(
    userId: string,
    sessionId: string,
    ipAddress?: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.authSession.updateMany({
        where: {
          id: sessionId,
          userId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });

      await this.auditService.record(
        {
          actorUserId: userId,
          action: 'AUTH_LOGOUT',
          entityType: 'AuthSession',
          entityId: sessionId,
          ipAddress,
        },
        tx,
      );
    });
  }

  async logoutAll(userId: string, ipAddress?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.authSession.updateMany({
        where: {
          userId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });

      await this.auditService.record(
        {
          actorUserId: userId,
          action: 'AUTH_LOGOUT_ALL',
          entityType: 'User',
          entityId: userId,
          metadata: { revokedSessions: result.count },
          ipAddress,
        },
        tx,
      );
    });
  }

  async listSessions(userId: string, currentSessionId: string) {
    const sessions = await this.prisma.authSession.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        lastUsedAt: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    return sessions.map((session) => ({
      ...session,
      isCurrent: session.id === currentSessionId,
    }));
  }

  async revokeSession(
    userId: string,
    targetSessionId: string,
    ipAddress?: string,
  ): Promise<void> {
    const session = await this.prisma.authSession.findFirst({
      where: {
        id: targetSessionId,
        userId,
      },
      select: { id: true, revokedAt: true },
    });

    if (!session) {
      throw new NotFoundException('Session not found');
    }

    if (session.revokedAt !== null) {
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.authSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });

      await this.auditService.record(
        {
          actorUserId: userId,
          action: 'AUTH_SESSION_REVOKED',
          entityType: 'AuthSession',
          entityId: session.id,
          ipAddress,
        },
        tx,
      );
    });
  }

  async forgotPassword(
    dto: ForgotPasswordDto,
    ipAddress?: string,
  ): Promise<{ message: string }> {
    const email = this.normalizeEmail(dto.email);
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, name: true, email: true, status: true },
    });

    if (user && user.status === UserStatus.ACTIVE) {
      const rawToken = await this.prisma.$transaction(async (tx) => {
        const token = await this.createAuthTokenTx(
          tx,
          user.id,
          AuthTokenType.PASSWORD_RESET,
          15 * 60 * 1000,
        );

        await this.auditService.record(
          {
            actorUserId: user.id,
            action: 'AUTH_PASSWORD_RESET_REQUESTED',
            entityType: 'User',
            entityId: user.id,
            ipAddress,
          },
          tx,
        );

        return token;
      });

      await this.authEmailService.sendPasswordReset(
        user.email,
        user.name,
        rawToken,
      );
    }

    return {
      message:
        'If an account with that email exists, a password reset link has been sent.',
    };
  }

  async resetPassword(
    dto: ResetPasswordDto,
    ipAddress?: string,
  ): Promise<{ message: string }> {
    const tokenHash = this.hashToken(dto.token);
    const tokenRecord = await this.prisma.authToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        type: true,
        expiresAt: true,
        usedAt: true,
      },
    });

    if (
      !tokenRecord ||
      tokenRecord.type !== AuthTokenType.PASSWORD_RESET ||
      tokenRecord.usedAt !== null ||
      tokenRecord.expiresAt <= new Date()
    ) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const newPasswordHash = await this.passwordHasher.hash(dto.newPassword);

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.authToken.updateMany({
        where: { id: tokenRecord.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException('Invalid or expired password reset token');
      }

      await tx.user.update({
        where: { id: tokenRecord.userId },
        data: { passwordHash: newPasswordHash },
      });

      await tx.authSession.updateMany({
        where: { userId: tokenRecord.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await this.auditService.record(
        {
          actorUserId: tokenRecord.userId,
          action: 'AUTH_PASSWORD_RESET',
          entityType: 'User',
          entityId: tokenRecord.userId,
          ipAddress,
        },
        tx,
      );
    });

    return { message: 'Password has been reset successfully' };
  }

  async verifyEmail(
    dto: VerifyEmailDto,
    ipAddress?: string,
  ): Promise<{ message: string }> {
    const tokenHash = this.hashToken(dto.token);
    const tokenRecord = await this.prisma.authToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        type: true,
        expiresAt: true,
        usedAt: true,
      },
    });

    if (
      !tokenRecord ||
      tokenRecord.type !== AuthTokenType.EMAIL_VERIFICATION ||
      tokenRecord.usedAt !== null ||
      tokenRecord.expiresAt <= new Date()
    ) {
      throw new BadRequestException(
        'Invalid or expired email verification token',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.authToken.updateMany({
        where: { id: tokenRecord.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException(
          'Invalid or expired email verification token',
        );
      }

      await tx.user.update({
        where: { id: tokenRecord.userId },
        data: { emailVerifiedAt: new Date() },
      });

      await this.auditService.record(
        {
          actorUserId: tokenRecord.userId,
          action: 'AUTH_EMAIL_VERIFIED',
          entityType: 'User',
          entityId: tokenRecord.userId,
          ipAddress,
        },
        tx,
      );
    });

    return { message: 'Email verified successfully' };
  }

  async resendVerification(
    userId: string,
    ipAddress?: string,
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, emailVerifiedAt: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.emailVerifiedAt) {
      return { message: 'Email is already verified' };
    }

    const token = await this.prisma.$transaction(async (tx) => {
      const generated = await this.createAuthTokenTx(
        tx,
        user.id,
        AuthTokenType.EMAIL_VERIFICATION,
        24 * 60 * 60 * 1000,
      );

      await this.auditService.record(
        {
          actorUserId: user.id,
          action: 'AUTH_EMAIL_VERIFICATION_SENT',
          entityType: 'User',
          entityId: user.id,
          ipAddress,
        },
        tx,
      );

      return generated;
    });

    await this.authEmailService.sendEmailVerification(
      user.email,
      user.name,
      token,
    );

    return { message: 'Verification email queued' };
  }

  async issueSessionTx(
    tx: Prisma.TransactionClient,
    userId: string,
    meta: RequestMeta,
  ): Promise<AuthTokensResponse> {
    const sessionId = randomUUID();
    const familyId = randomUUID();

    const { refreshToken, refreshTokenHash } = await this.signRefreshToken(
      userId,
      sessionId,
      familyId,
    );
    const accessToken = await this.signAccessToken(userId, sessionId);

    await tx.authSession.create({
      data: {
        id: sessionId,
        userId,
        familyId,
        refreshTokenHash,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent?.slice(0, 500) ?? null,
        expiresAt: new Date(Date.now() + this.refreshTtlMs),
      },
    });

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.accessExpiresIn,
      sessionId,
    };
  }

  private async createAuthTokenTx(
    tx: Prisma.TransactionClient,
    userId: string,
    type: AuthTokenType,
    ttlMs: number,
  ): Promise<string> {
    await tx.authToken.updateMany({
      where: { userId, type, usedAt: null },
      data: { usedAt: new Date() },
    });

    const rawToken = randomBytes(32).toString('base64url');
    await tx.authToken.create({
      data: {
        userId,
        type,
        tokenHash: this.hashToken(rawToken),
        expiresAt: new Date(Date.now() + ttlMs),
      },
    });

    return rawToken;
  }

  private async revokeSessionFamily(
    familyId: string,
    userId: string,
    ipAddress?: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.authSession.updateMany({
        where: { familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await this.auditService.record(
        {
          actorUserId: userId,
          action: 'AUTH_REFRESH_TOKEN_REUSED',
          entityType: 'AuthSession',
          entityId: familyId,
          ipAddress,
        },
        tx,
      );
    });
  }

  private async signAccessToken(
    userId: string,
    sessionId: string,
  ): Promise<string> {
    return this.jwtService.signAsync(
      { sub: userId, sid: sessionId, type: 'access' },
      {
        secret: this.accessSecret,
        expiresIn: this.accessExpiresIn as JwtSignOptions['expiresIn'],
      },
    );
  }

  private async signRefreshToken(
    userId: string,
    sessionId: string,
    familyId: string,
  ): Promise<{ refreshToken: string; refreshTokenHash: string }> {
    const refreshToken = await this.jwtService.signAsync(
      {
        sub: userId,
        sid: sessionId,
        fid: familyId,
        jti: randomUUID(),
        type: 'refresh',
      },
      {
        secret: this.refreshSecret,
        expiresIn: this.refreshExpiresIn as JwtSignOptions['expiresIn'],
      },
    );
    return {
      refreshToken,
      refreshTokenHash: this.hashToken(refreshToken),
    };
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private handlePrismaUniqueError(error: unknown, message: string): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(message);
    }
    throw error;
  }
}
