import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { Entrepot } from './entities/entrepot.entity';
import { ControleInventaire } from './entities/controle-inventaire.entity';
import { PiecePreuve } from './entities/piece-preuve.entity';
import { Produit } from '../products/entities/produit.entity';

import { InventaireService } from './inventaire/inventaire.service';
import { InventaireController } from './inventaire/inventaire.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Entrepot,
      ControleInventaire,
      PiecePreuve,
      Produit,
    ]),
    MulterModule.register({
      storage: memoryStorage(),
      limits: {
        fileSize: 10 * 1024 * 1024,
      },
    }),
  ],
  controllers: [InventaireController],
  providers: [InventaireService],
  exports: [TypeOrmModule, InventaireService],
})
export class InventaireModule {}
