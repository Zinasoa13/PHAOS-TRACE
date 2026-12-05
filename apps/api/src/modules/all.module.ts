import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Distribution } from './distributions/entities/distribution.entity/distribution.entity';
import { Produit } from './products/entities/produit.entity';
import { PiecePreuve } from './inventaire/entities/piece-preuve.entity';
import { CodeQR } from './qr/entities/code-qr.entity';
import { Entrepot } from './entrepots/entities/entrepot.entity';
import { DistributionsController } from './distributions/distributions.controller';
import { DistributionsService } from './distributions/distributions.service';
import { DistributionDolibarrSyncProcessor } from './distributions/distribution-dolibarr-sync.processor';
import { RolesGuard } from '../common/guards/roles.guard';
import { TransfertsModule } from './transferts/transferts.module';
import { StockModule } from './stock/stock.module';
import { EntrepotsModule } from './entrepots/entrepots.module';
import { RiskModule } from './risk/risk.module';
import { AbonnementsModule } from './abonnements/abonnements.module';
import { ExpeditionsModule } from './expeditions/expeditions.module';
import { DolibarrModule } from './dolibarr/dolibarr.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Distribution,
      Produit,
      CodeQR,
      PiecePreuve,
      Entrepot,
    ]),
    EventEmitterModule,
    TransfertsModule,
    StockModule,
    EntrepotsModule,
    RiskModule,
    AbonnementsModule,
    ExpeditionsModule,
    forwardRef(() => DolibarrModule),
  ],
  controllers: [DistributionsController],
  providers: [DistributionsService, DistributionDolibarrSyncProcessor, RolesGuard],
  exports: [TypeOrmModule, DistributionsService],
})
export class DistributionsModule {}