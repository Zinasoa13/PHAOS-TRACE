import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Commande } from './entities/commande.entity';
import { CommandeProduit } from './entities/commande-produit.entity';
import { Expedition } from '../expeditions/entities/expedition.entity';
import { Produit } from '../products/entities/produit.entity';
import { CodeQR } from '../qr/entities/code-qr.entity';

/**
 * Module de gestion des commandes validées et expéditions Dolibarr (Tâche 2.1).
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
  ],
  exports: [TypeOrmModule],
})
export class CommandesExpeditionsModule {}
