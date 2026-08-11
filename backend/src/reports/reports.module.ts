import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

/**
 * Reporting reads across wallets and transactions with aggregate SQL, so it
 * uses the DataSource directly rather than the per-entity repositories.
 */
@Module({
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
