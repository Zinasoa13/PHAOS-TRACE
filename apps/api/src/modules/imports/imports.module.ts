import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LotImport } from './entities/lot-import.entity';
import { LotProduit } from '../products/entities/lot-produit.entity';
import { Produit } from '../products/entities/produit.entity';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';
import { ExcelParserService } from './excel-parser.service';

@Module({
  imports: [TypeOrmModule.forFeature([LotImport, LotProduit, Produit])],
  controllers: [ImportsController],
  providers: [ImportsService, ExcelParserService],
  exports: [TypeOrmModule, ImportsService, ExcelParserService],
})
export class ImportsModule {}
