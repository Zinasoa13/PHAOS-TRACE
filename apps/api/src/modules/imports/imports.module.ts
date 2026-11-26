import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LotImport } from './entities/lot-import.entity';
import { LotProduit } from '../products/entities/lot-produit.entity';
import { Produit } from '../products/entities/produit.entity';

@Module({
  imports: [TypeOrmModule.forFeature([LotImport, LotProduit, Produit])],
  exports: [TypeOrmModule],
})
export class ImportsModule {}
