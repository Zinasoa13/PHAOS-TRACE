import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DolibarrApiClient } from './infrastructure/dolibarr-api.client';
import { TiersDolibarrService } from './application/tiers-dolibarr.service';
import { DolibarrController } from './presentation/dolibarr.controller';
import { TestApiController } from './infrastructure/test-api.controller';
import { DOLIBARR_GATEWAY } from './domain/dolibarr-gateway.interface';
import { dolibarrConfig } from '../../config/configuration';
import { DolibarrService } from './dolibarr/dolibarr.service';
import { DolibarrSyncQueue } from './infrastructure/dolibarr-sync.processor';
import { Expedition } from '../expeditions/entities/expedition.entity';
import { Produit } from '../products/entities/produit.entity';
import { CodeQR } from '../qr/entities/code-qr.entity';

/**
 * Module Dolibarr
 *
 * Regroupe l'ensemble des services et contrôleurs liés à l'intégration
 * avec l'ERP Dolibarr :
 * - DolibarrApiClient : client HTTP bas-niveau (authentification, retry, timeout)
 * - TiersDolibarrService : service de synchronisation des tiers
 * - DolibarrController : contrôleur REST d'exposition de synchronisation des tiers
 * - TestApiController : contrôleur de test pour vérifier la connexion
 * - DolibarrSyncQueue : file de resynchronisation avec accès au repository Expedition
 */
@Module({
  imports: [
    HttpModule.register({
      timeout: 10000,
      maxRedirects: 3,
    }),
    ConfigModule.forFeature(dolibarrConfig),
    TypeOrmModule.forFeature([Expedition, Produit, CodeQR]),
  ],
  controllers: [DolibarrController, TestApiController],
  providers: [
    DolibarrApiClient,
    TiersDolibarrService,
    {
      provide: DOLIBARR_GATEWAY,
      useExisting: TiersDolibarrService,
    },
    DolibarrService,
    DolibarrSyncQueue,
  ],
  exports: [
    DolibarrApiClient,
    TiersDolibarrService,
    DOLIBARR_GATEWAY,
    DolibarrService,
    DolibarrSyncQueue,
  ],
})
export class DolibarrModule {}