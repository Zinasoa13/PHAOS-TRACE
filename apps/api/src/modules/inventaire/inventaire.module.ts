import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Entrepot } from './entities/entrepot.entity';
import { ControleInventaire } from './entities/controle-inventaire.entity';
import { PiecePreuve } from './entities/piece-preuve.entity';

import { InventaireService } from './inventaire/inventaire.service';
import { InventaireController } from './inventaire/inventaire.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Entrepot, ControleInventaire, PiecePreuve])],
  controllers: [InventaireController],
  providers: [InventaireService],
  exports: [TypeOrmModule],
})
export class InventaireModule {}
