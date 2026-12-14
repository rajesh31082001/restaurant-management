import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { RedisService } from '../../database/redis.service.js';

export type DependencyState = 'up' | 'down';

export interface DependencyHealth {
  status: DependencyState;
  responseTimeMs: number;
}

export interface LivenessResponse {
  status: 'ok';
  timestamp: string;
  uptimeSeconds: number;
}

export interface ReadinessResponse {
  status: 'ok' | 'error';
  timestamp: string;
  uptimeSeconds: number;
  services: {
    database: DependencyHealth;
    redis: DependencyHealth;
  };
}

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  checkLiveness(): LivenessResponse {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }

  async checkReadiness(): Promise<ReadinessResponse> {
    const [database, redis] = await Promise.all([
      this.probeDependency('database', () => this.prisma.ping()),
      this.probeDependency('redis', async () => {
        const pong = await this.redis.ping();
        if (pong !== 'PONG') {
          throw new Error(`Unexpected Redis PING response: ${pong}`);
        }
      }),
    ]);

    const allUp = database.status === 'up' && redis.status === 'up';

    return {
      status: allUp ? 'ok' : 'error',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      services: {
        database,
        redis,
      },
    };
  }

  private async probeDependency(
    name: string,
    probe: () => Promise<unknown>,
  ): Promise<DependencyHealth> {
    const startedAt = performance.now();
    try {
      await probe();
      return {
        status: 'up',
        responseTimeMs: Math.round(performance.now() - startedAt),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Health check failed for ${name}: ${message}`);
      return {
        status: 'down',
        responseTimeMs: Math.round(performance.now() - startedAt),
      };
    }
  }
}
