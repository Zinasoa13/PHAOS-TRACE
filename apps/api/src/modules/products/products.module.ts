import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Produit } from './entities/produit.entity';
import { LotProduit } from './entities/lot-produit.entity';
import { LotImport } from '../imports/entities/lot-import.entity';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { DolibarrModule } from '../dolibarr/dolibarr.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([LotImport, LotProduit, Produit]),
    DolibarrModule,
  ],
  exports: [TypeOrmModule],
  controllers: [ProductsController],
  providers: [ProductsService],
})
export class ProductsModule {}
