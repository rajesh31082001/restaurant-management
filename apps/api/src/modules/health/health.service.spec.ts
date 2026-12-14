import { describe, expect, it, vi, beforeEach } from 'vitest';
import { HealthService } from './health.service.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { RedisService } from '../../database/redis.service.js';

describe('HealthService', () => {
  let prisma: { ping: ReturnType<typeof vi.fn> };
  let redis: { ping: ReturnType<typeof vi.fn> };
  let service: HealthService;

  beforeEach(() => {
    prisma = { ping: vi.fn().mockResolvedValue(undefined) };
    redis = { ping: vi.fn().mockResolvedValue('PONG') };
    service = new HealthService(
      prisma as unknown as PrismaService,
      redis as unknown as RedisService,
    );
  });

  describe('checkLiveness', () => {
    it('returns ok status with timestamp and uptimeSeconds', () => {
      const result = service.checkLiveness();
      expect(result.status).toBe('ok');
      expect(typeof result.timestamp).toBe('string');
      expect(typeof result.uptimeSeconds).toBe('number');
    });
  });

  describe('checkReadiness', () => {
    it('returns ok when both database and redis are healthy', async () => {
      const result = await service.checkReadiness();

      expect(result.status).toBe('ok');
      expect(result.services.database.status).toBe('up');
      expect(result.services.redis.status).toBe('up');
      expect(prisma.ping).toHaveBeenCalledTimes(1);
      expect(redis.ping).toHaveBeenCalledTimes(1);
    });

    it('returns error when database ping fails', async () => {
      prisma.ping.mockRejectedValueOnce(new Error('DB connection refused'));

      const result = await service.checkReadiness();

      expect(result.status).toBe('error');
      expect(result.services.database.status).toBe('down');
      expect(result.services.redis.status).toBe('up');
    });

    it('returns error when redis ping fails or returns unexpected response', async () => {
      redis.ping.mockResolvedValueOnce('ERR');

      const result = await service.checkReadiness();

      expect(result.status).toBe('error');
      expect(result.services.database.status).toBe('up');
      expect(result.services.redis.status).toBe('down');
    });
  });
});
