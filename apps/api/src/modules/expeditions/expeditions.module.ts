import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { memoryStorage } from 'multer';
import { Expedition } from './entities/expedition.entity';
import { ExpeditionProduit } from './entities/expedition-produit.entity';
import { Produit } from '../products/entities/produit.entity';
import { CodeQR } from '../qr/entities/code-qr.entity';
import { DolibarrModule } from '../dolibarr/dolibarr.module';
import { ExpeditionsController } from './expeditions/expeditions.controller';
import { ExpeditionsService } from './expeditions/expeditions.service';
import { ExpeditionsListener } from './expeditions.listener';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Expedition,
      ExpeditionProduit,
      Produit,
      CodeQR,
    ]),
    MulterModule.register({ storage: memoryStorage() }),
    EventEmitterModule.forRoot(),
    DolibarrModule,
  ],
  controllers: [ExpeditionsController],
  providers: [ExpeditionsService, ExpeditionsListener],
  exports: [TypeOrmModule, ExpeditionsService, ExpeditionsListener],
})
export class ExpeditionsModule {}
