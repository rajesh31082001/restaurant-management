import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../../common/security/decorators.js';
import {
  HealthService,
  type LivenessResponse,
  type ReadinessResponse,
} from './health.service.js';

@ApiTags('Health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Check API, database, and Redis readiness' })
  @ApiOkResponse({ description: 'All core services are operational' })
  @ApiServiceUnavailableResponse({
    description: 'One or more core services are unavailable',
  })
  async check(): Promise<ReadinessResponse> {
    return this.evaluateReadiness();
  }

  @Get('live')
  @ApiOperation({ summary: 'Liveness probe for process availability' })
  @ApiOkResponse({ description: 'Process is running' })
  live(): LivenessResponse {
    return this.healthService.checkLiveness();
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe for core infrastructure dependencies' })
  @ApiOkResponse({ description: 'All core services are ready' })
  @ApiServiceUnavailableResponse({
    description: 'One or more core services are unavailable',
  })
  async ready(): Promise<ReadinessResponse> {
    return this.evaluateReadiness();
  }

  private async evaluateReadiness(): Promise<ReadinessResponse> {
    const result = await this.healthService.checkReadiness();
    if (result.status !== 'ok') {
      throw new ServiceUnavailableException(result);
    }
    return result;
  }
}
