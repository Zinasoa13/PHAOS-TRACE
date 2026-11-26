import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LotImport } from './entities/lot-import.entity';
import { LotProduit } from '../products/entities/lot-produit.entity';
import { Produit } from '../products/entities/produit.entity';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';

@Module({
  imports: [TypeOrmModule.forFeature([LotImport, LotProduit, Produit])],
  controllers: [ImportsController],
  providers: [ImportsService],
  exports: [TypeOrmModule, ImportsService],
})
export class ImportsModule {}
