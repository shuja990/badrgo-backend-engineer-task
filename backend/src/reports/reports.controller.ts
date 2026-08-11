import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DailySummaryResponseDto } from './dto/daily-summary.dto';
import { OverviewResponseDto } from './dto/overview.dto';
import { ReportQueryDto } from './dto/report-query.dto';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('daily-summary')
  @ApiOperation({
    summary: 'Credits, debits and activity grouped by calendar day',
    description:
      'Defaults to the last 30 days. Days are UTC calendar days so the report reads the same ' +
      'from any machine. Monetary totals are scoped to one currency because summing different ' +
      'currencies is meaningless.',
  })
  @ApiOkResponse({ type: DailySummaryResponseDto })
  async getDailySummary(@Query() query: ReportQueryDto): Promise<DailySummaryResponseDto> {
    return this.reportsService.getDailySummary(query);
  }

  @Get('overview')
  @ApiOperation({
    summary: 'Portfolio totals for the dashboard',
    description:
      'Supporting endpoint for the operations dashboard: wallet counts, total balance held, ' +
      'lifetime credits and debits, and transaction counts.',
  })
  @ApiOkResponse({ type: OverviewResponseDto })
  async getOverview(@Query() query: ReportQueryDto): Promise<OverviewResponseDto> {
    return this.reportsService.getOverview(query);
  }
}
