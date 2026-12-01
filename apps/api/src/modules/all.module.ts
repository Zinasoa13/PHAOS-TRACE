import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Distribution } from './distributions/entities/distribution.entity/distribution.entity';
import { Produit } from './products/entities/produit.entity';
import { PiecePreuve } from './inventaire/entities/piece-preuve.entity';
import { CodeQR } from './qr/entities/code-qr.entity';
import { Entrepot } from './inventaire/entities/entrepot.entity';
import { DistributionsController } from './distributions/distributions.controller';
import { DistributionsService } from './distributions/distributions.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { TransfertsModule } from './transferts/transferts.module';
import { StockModule } from './stock/stock.module';
import { EntrepotsModule } from './entrepots/entrepots.module';
import { RiskModule } from './risk/risk.module';
import { AbonnementsModule } from './abonnements/abonnements.module';
import { ExpeditionsController } from './expeditions/expeditions/expeditions.controller';
import { ExpeditionsService } from './expeditions/expeditions/expeditions.service';
import { ExpeditionsModule } from './expeditions/expeditions.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Distribution, Produit, CodeQR, PiecePreuve, Entrepot]),
    EventEmitterModule,
    TransfertsModule,
    StockModule,
    EntrepotsModule,
    RiskModule,
    AbonnementsModule,
    ExpeditionsModule,
  ],
  controllers: [DistributionsController, ExpeditionsController],
  providers: [DistributionsService, RolesGuard, ExpeditionsService],
  exports: [TypeOrmModule, DistributionsService],
})
export class DistributionsModule {}
