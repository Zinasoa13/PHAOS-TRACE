import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LotImport } from './entities/lot-import.entity';
import { LotProduit } from '../products/entities/lot-produit.entity';
import { Produit } from '../products/entities/produit.entity';
import { Beneficiaire } from '../beneficiaires/entities/beneficiaire.entity';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';
import { ExcelParserService } from './excel-parser.service';
import { SerialLotGeneratorService } from './serial-lot-generator.service';
import { ControleConformiteService } from './controle-conformite.service';
import { DolibarrModule } from '../dolibarr/dolibarr.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([LotImport, LotProduit, Produit, Beneficiaire]),
    DolibarrModule,
  ],
  controllers: [ImportsController],
  providers: [
    ImportsService,
    ExcelParserService,
    SerialLotGeneratorService,
    ControleConformiteService,
  ],
  exports: [
    TypeOrmModule,
    ImportsService,
    ExcelParserService,
    SerialLotGeneratorService,
    ControleConformiteService,
  ],
})
export class ImportsModule {}
