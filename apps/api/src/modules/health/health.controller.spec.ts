import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { HealthController } from './health.controller.js';
import type { HealthService, ReadinessResponse } from './health.service.js';

describe('HealthController', () => {
  let healthService: {
    checkLiveness: ReturnType<typeof vi.fn>;
    checkReadiness: ReturnType<typeof vi.fn>;
  };
  let controller: HealthController;

  beforeEach(() => {
    healthService = {
      checkLiveness: vi.fn().mockReturnValue({
        status: 'ok',
        timestamp: '2026-12-14T00:00:00.000Z',
        uptimeSeconds: 10,
      }),
      checkReadiness: vi.fn(),
    };
    controller = new HealthController(
      healthService as unknown as HealthService,
    );
  });

  it('returns liveness status', () => {
    expect(controller.live().status).toBe('ok');
  });

  it('returns readiness payload when healthy', async () => {
    const healthy: ReadinessResponse = {
      status: 'ok',
      timestamp: '2026-12-14T00:00:00.000Z',
      uptimeSeconds: 10,
      services: {
        database: { status: 'up', responseTimeMs: 2 },
        redis: { status: 'up', responseTimeMs: 1 },
      },
    };
    healthService.checkReadiness.mockResolvedValueOnce(healthy);

    await expect(controller.check()).resolves.toEqual(healthy);
  });

  it('throws ServiceUnavailableException when readiness fails', async () => {
    const unhealthy: ReadinessResponse = {
      status: 'error',
      timestamp: '2026-12-14T00:00:00.000Z',
      uptimeSeconds: 10,
      services: {
        database: { status: 'down', responseTimeMs: 5 },
        redis: { status: 'up', responseTimeMs: 1 },
      },
    };
    healthService.checkReadiness.mockResolvedValueOnce(unhealthy);

    await expect(controller.ready()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
