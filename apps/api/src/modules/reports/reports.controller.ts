import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { RoleName } from '../../common/enums';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { SuperadminReportService } from './superadmin-report.service';

@Controller('api/v1/reports')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReportsController {
  constructor(
    private readonly superadminReportService: SuperadminReportService,
  ) {}

  @Get('superadmin/objectifs-distribution')
  @Roles(RoleName.SUPER_ADMIN)
  async obtenirObjectifsDistribution(
    @Res({ passthrough: true }) res: Response,
    @Query('includeCompleted') includeCompleted?: string,
    @Query('statut') statut?: 'vert' | 'orange' | 'rouge',
    @Query('projet_id') projetId?: string,
    @Query('region') region?: string,
    @Query('format') format?: 'json' | 'csv',
  ) {
    const rapport =
      await this.superadminReportService.obtenirObjectifsDistribution({
        includeCompleted: includeCompleted === 'true',
        statut,
        projet_id: projetId,
        region,
      });

    if (format === 'csv') {
      const csv = this.superadminReportService.genererCsvObjectifs(
        rapport.items,
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="objectifs-distribution-regions.csv"',
      );
      return csv;
    }

    return {
      success: true,
      data: rapport,
    };
  }
}
