import { Module } from '@nestjs/common';
import { RiskService, RisqueService } from './risk/risk.service';

@Module({
  providers: [
    RiskService,
    {
      provide: 'RisqueService',
      useExisting: RiskService,
    },
  ],
  exports: [RiskService, 'RisqueService'],
})
export class RiskModule {}

export { RiskModule as RisqueModule };
