import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Commande } from './entities/commande.entity';
import { CommandeProduit } from './entities/commande-produit.entity';
import { Expedition } from '../expeditions/entities/expedition.entity';
import { Produit } from '../products/entities/produit.entity';
import { CodeQR } from '../qr/entities/code-qr.entity';
import { DolibarrModule } from '../dolibarr/dolibarr.module';
import { ExpeditionsController } from './commandes/commandes.controller';
import { CommandesService } from './commandes/commandes.service';

/**
 * Module de gestion des commandes validées et expéditions Dolibarr (Tâches 2.1 & 2.3).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Commande,
      Expedition,
      CommandeProduit,
      Produit,
      CodeQR,
    ]),
    DolibarrModule,
  ],
  controllers: [ExpeditionsController],
  providers: [CommandesService],
  exports: [TypeOrmModule, CommandesService],
})
export class CommandesExpeditionsModule {}
