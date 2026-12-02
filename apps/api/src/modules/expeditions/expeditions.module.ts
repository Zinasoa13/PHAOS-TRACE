import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { memoryStorage } from 'multer';
import { Expedition } from './entities/expedition.entity';
import { Commande } from '../commandes/entities/commande.entity';
import { CommandeProduit } from '../commandes/entities/commande-produit.entity';
import { Produit } from '../products/entities/produit.entity';
import { CodeQR } from '../qr/entities/code-qr.entity';
import { DolibarrModule } from '../dolibarr/dolibarr.module';
import { ExpeditionsController } from './expeditions/expeditions.controller';
import { ExpeditionsService } from './expeditions/expeditions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Expedition,
      Commande,
      CommandeProduit,
      Produit,
      CodeQR,
    ]),
    MulterModule.register({ storage: memoryStorage() }),
    EventEmitterModule.forRoot(),
    DolibarrModule,
  ],
  controllers: [ExpeditionsController],
  providers: [ExpeditionsService],
  exports: [TypeOrmModule, ExpeditionsService],
})
export class ExpeditionsModule {}