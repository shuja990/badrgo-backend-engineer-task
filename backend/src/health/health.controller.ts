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
    // A trivial query proves the pool can actually reach PostgreSQL; reporting
    // "ok" purely because the process is running would hide a dead database.
    let database = 'disconnected';
    try {
      await this.dataSource.query('SELECT 1');
      database = 'connected';
    } catch {
      database = 'disconnected';
    }

    return {
      status: database === 'connected' ? 'ok' : 'degraded',
      database,
      timestamp: new Date().toISOString(),
    };
  }
}
