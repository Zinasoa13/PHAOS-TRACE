import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { memoryStorage } from 'multer';
import { Retour } from './entities/retour.entity';
import { Rebut } from './entities/rebut.entity';
import { SuiviUsageSAV } from './entities/suivi-usage-sav.entity';
import { Produit } from '../products/entities/produit.entity';
import { Entrepot } from '../entrepots/entities/entrepot.entity';
import { CodeQR } from '../qr/entities/code-qr.entity';
import { PiecePreuve } from '../inventaire/entities/piece-preuve.entity';
import { User } from '../identity/users/entities/user.entity';
import { AuditModule } from '../audit/audit.module';
import { ProductsModule } from '../products/products.module';
import { RetoursController } from './retours.controller';
import { RetoursService } from './retours.service';
import { RebutsController } from './rebuts.controller';
import { RebutsService } from './rebuts.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Retour,
      Rebut,
      SuiviUsageSAV,
      Produit,
      Entrepot,
      CodeQR,
      PiecePreuve,
      User,
    ]),
    MulterModule.register({ storage: memoryStorage() }),
    EventEmitterModule,
    AuditModule,
    ProductsModule,
  ],
  controllers: [RetoursController, RebutsController],
  providers: [RetoursService, RebutsService],
  exports: [TypeOrmModule, RetoursService, RebutsService],
})
export class SavModule {}
