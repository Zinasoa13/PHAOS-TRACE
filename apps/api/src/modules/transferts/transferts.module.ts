import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { Transfert } from './entities/transfert.entity';
import { Produit } from '../products/entities/produit.entity';
import { Entrepot } from '../entrepots/entities/entrepot.entity';
import { Alerte } from '../alertes/entities/alerte.entity';
import { ProductsModule } from '../products/products.module';
import { EntrepotsModule } from '../entrepots/entrepots.module';
import { AlertesModule } from '../alertes/alertes.module';
import { RiskModule } from '../risk/risk.module';
import { TransfertsController } from './transferts/transferts.controller';
import { TransfertsService } from './transferts.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Transfert, Produit, Entrepot, Alerte]),
    MulterModule.register({ storage: memoryStorage() }),
    forwardRef(() => ProductsModule),
    forwardRef(() => EntrepotsModule),
    AlertesModule,
    RiskModule,
  ],
  controllers: [TransfertsController],
  providers: [TransfertsService],
  exports: [TypeOrmModule, TransfertsService],
})
export class TransfertsModule {}
