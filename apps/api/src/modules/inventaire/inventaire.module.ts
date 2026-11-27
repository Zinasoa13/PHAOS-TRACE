import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { Entrepot } from './entities/entrepot.entity';
import { ControleInventaire } from './entities/controle-inventaire.entity';
import { PiecePreuve } from './entities/piece-preuve.entity';
import { Produit } from '../products/entities/produit.entity';
import { AlerteAnomalie } from '../qr/entities/alerte-anomalie.entity';

import { InventaireService } from './inventaire/inventaire.service';
import { InventaireController } from './inventaire/inventaire.controller';
import { ControleInventaireService } from './controle-inventaire/controle-inventaire.service';
import { AlertesModule } from '../alertes/alertes.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Entrepot,
      ControleInventaire,
      PiecePreuve,
      Produit,
      AlerteAnomalie,
    ]),
    AlertesModule,
    MulterModule.register({
      storage: memoryStorage(),
      limits: {
        fileSize: 10 * 1024 * 1024,
      },
    }),
  ],
  controllers: [InventaireController],
  providers: [
    InventaireService,
    ControleInventaireService,
  ],
  exports: [TypeOrmModule, InventaireService, ControleInventaireService],
})
export class InventaireModule {}
