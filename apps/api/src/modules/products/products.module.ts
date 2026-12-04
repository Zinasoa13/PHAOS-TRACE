import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Produit } from './entities/produit.entity';
import { LotProduit } from './entities/lot-produit.entity';
import { LotImport } from '../imports/entities/lot-import.entity';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { DolibarrModule } from '../dolibarr/dolibarr.module';
import { ProductHistoryService } from './product-history.service';
import { CodeQR } from '../qr/entities/code-qr.entity';
import { ControleInventaire } from '../inventaire/entities/controle-inventaire.entity';
import { PiecePreuve } from '../inventaire/entities/piece-preuve.entity';
import { Entrepot } from '../inventaire/entities/entrepot.entity';
import { RolesGuard } from '../../common/guards/roles.guard';
import { QrModule } from '../qr/qr.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      LotImport,
      LotProduit,
      Produit,
      CodeQR,
      ControleInventaire,
      PiecePreuve,
      Entrepot,
    ]),
    DolibarrModule,
    QrModule,
  ],
  exports: [TypeOrmModule, ProductsService, ProductHistoryService],
  controllers: [ProductsController],
  providers: [ProductsService, ProductHistoryService, RolesGuard],
})
export class ProductsModule {}
