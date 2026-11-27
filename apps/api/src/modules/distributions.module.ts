import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Distribution } from './distributions/entities/distribution.entity/distribution.entity';
import { Produit } from './products/entities/produit.entity';
import { PiecePreuve } from './inventaire/entities/piece-preuve.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Distribution, Produit, PiecePreuve])],
  exports: [TypeOrmModule],
})
export class DistributionsModule {}
