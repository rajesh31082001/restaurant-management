import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { Throttle } from '@nestjs/throttler';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/bootstrap/configure-app.js';
import { Public } from '../src/common/security/decorators.js';

@Controller('test-security')
class TestThrottleController {
  @Public()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Get('burst')
  burst() {
    return { ok: true };
  }
}

describe('Phase 14 Security Hardening & Rate Limiting (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestThrottleController],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('applies strict Helmet security headers and hides X-Powered-By', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .expect(200);

    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('enforces route rate limits with 429 while keeping health probes exempt', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/test-security/burst')
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/test-security/burst')
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/test-security/burst')
      .expect(200);

    const limited = await request(app.getHttpServer())
      .get('/api/v1/test-security/burst')
      .expect(429);
    expect(limited.body.statusCode).toBe(429);

    // Health checks must always remain available even when another route is throttled
    await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .expect(200);
  });
});
