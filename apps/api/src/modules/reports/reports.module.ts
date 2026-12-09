import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjetRegion } from '../projets/entities/projet-region.entity';
import { ProjetsModule } from '../projets/projets.module';
import { ReportsController } from './reports.controller';
import { SuperadminReportService } from './superadmin-report.service';

@Module({
  imports: [TypeOrmModule.forFeature([ProjetRegion]), ProjetsModule],
  controllers: [ReportsController],
  providers: [SuperadminReportService],
  exports: [SuperadminReportService],
})
export class ReportsModule {}
