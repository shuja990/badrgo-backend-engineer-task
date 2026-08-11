import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  @Get()
  @ApiOperation({
    summary: 'Liveness and database connectivity check',
    description:
      'Used by Docker healthchecks and by the frontend to distinguish "API is down" from "request failed".',
  })
  @ApiOkResponse({
    schema: {
      example: { status: 'ok', database: 'connected', timestamp: '2026-08-11T09:00:00.000Z' },
    },
  })
  async check() {
    const isConnected = await this.canReachDatabase();

    return {
      status: isConnected ? 'ok' : 'degraded',
      database: isConnected ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * A trivial query proves the pool can actually reach PostgreSQL. Reporting
   * "ok" purely because the Node process is running would let a container pass
   * its healthcheck while the database behind it is unreachable.
   */
  private async canReachDatabase(): Promise<boolean> {
    try {
      await this.dataSource.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }
}
