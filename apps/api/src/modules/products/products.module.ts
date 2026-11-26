import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Produit } from './entities/produit.entity';
import { LotProduit } from './entities/lot-produit.entity';
import { LotImport } from '../imports/entities/lot-import.entity';

@Module({
  imports: [TypeOrmModule.forFeature([LotImport, LotProduit, Produit])],
  exports: [TypeOrmModule],
})
export class ProductsModule {}
