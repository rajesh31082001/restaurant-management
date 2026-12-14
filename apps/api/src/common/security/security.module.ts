import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { PlatformAdminGuard } from './guards/platform-admin.guard.js';
import { TenantAccessGuard } from './guards/tenant-access.guard.js';
import { PasswordHasher } from './password-hasher.service.js';

@Global()
@Module({
  imports: [JwtModule.register({})],
  providers: [
    PasswordHasher,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PlatformAdminGuard },
    { provide: APP_GUARD, useClass: TenantAccessGuard },
  ],
  exports: [JwtModule, PasswordHasher],
})
export class SecurityModule {}
