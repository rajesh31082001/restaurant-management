import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { SecurityModule } from './common/security/security.module.js';
import { validateEnv } from './config/env.validation.js';
import { PrismaModule } from './database/prisma.module.js';
import { RedisModule } from './database/redis.module.js';
import { RealtimeModule } from './gateways/realtime.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { BranchesModule } from './modules/branches/branches.module.js';
import { BillingModule } from './modules/billing/billing.module.js';
import { FeedbackModule } from './modules/feedback/feedback.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { KitchenModule } from './modules/kitchen/kitchen.module.js';
import { MembershipsModule } from './modules/memberships/memberships.module.js';
import { MenuModule } from './modules/menu/menu.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { PlatformModule } from './modules/platform/platform.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { RestaurantsModule } from './modules/restaurants/restaurants.module.js';
import { TablesModule } from './modules/tables/tables.module.js';
import { UsersModule } from './modules/users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validate: validateEnv,
    }),

    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const nodeEnv = config.get<string>('NODE_ENV') ?? 'development';
        const level =
          config.get<string>('LOG_LEVEL') ??
          (nodeEnv === 'test' ? 'silent' : 'info');

        return {
          pinoHttp: {
            level,
            genReqId: (req, res) => {
              const incoming = req.headers['x-request-id'];
              const id =
                typeof incoming === 'string' && /^[\w.-]{1,128}$/.test(incoming)
                  ? incoming
                  : randomUUID();
              res.setHeader('X-Request-Id', id);
              return id;
            },
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'res.headers["set-cookie"]',
                'req.body.password',
                'req.body.newPassword',
                'req.body.passwordHash',
                'req.body.refreshToken',
                'req.body.token',
              ],
              censor: '[REDACTED]',
            },
            customProps: () => ({
              service: config.get<string>('APP_NAME') ?? 'restro-api',
            }),
          },
        };
      },
    }),

    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: config.get<number>('THROTTLE_TTL_MS') ?? 60_000,
          limit: config.get<number>('THROTTLE_LIMIT') ?? 300,
        },
      ],
    }),

    PrismaModule,
    RedisModule,
    SecurityModule,
    AuditModule,
    RealtimeModule,
    HealthModule,
    UsersModule,
    AuthModule,
    RestaurantsModule,
    BranchesModule,
    MembershipsModule,
    MenuModule,
    TablesModule,
    OrdersModule,
    KitchenModule,
    BillingModule,
    PaymentsModule,
    NotificationsModule,
    InventoryModule,
    ReportsModule,
    FeedbackModule,
    PlatformModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
