import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';

import { DolibarrApiClient } from './infrastructure/dolibarr-api.client';
import { TiersDolibarrService } from './application/tiers-dolibarr.service';
import { DolibarrController } from './presentation/dolibarr.controller';
import { TestApiController } from './infrastructure/test-api.controller';
import { DOLIBARR_GATEWAY } from './domain/dolibarr-gateway.interface';
import { dolibarrConfig } from '../../config/configuration';
import { DolibarrService } from './dolibarr/dolibarr.service';
import { DolibarrSyncQueue } from './infrastructure/dolibarr-sync.processor';

/**
 * Module Dolibarr
 *
 * Regroupe l'ensemble des services et contrôleurs liés à l'intégration
 * avec l'ERP Dolibarr :
 * - DolibarrApiClient : client HTTP bas-niveau (authentification, retry, timeout)
 * - TiersDolibarrService : service de synchronisation des tiers
 * - DolibarrController : contrôleur REST d'exposition de synchronisation des tiers
 * - TestApiController : contrôleur de test pour vérifier la connexion
 */
@Module({
  imports: [
    HttpModule.register({
      timeout: 10000,
      maxRedirects: 3,
    }),
    ConfigModule.forFeature(dolibarrConfig),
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
