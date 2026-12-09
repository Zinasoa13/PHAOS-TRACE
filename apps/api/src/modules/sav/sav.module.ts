import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Retour } from './entities/retour.entity';
import { Produit } from '../products/entities/produit.entity';
import { Entrepot } from '../entrepots/entities/entrepot.entity';
import { PiecePreuve } from '../inventaire/entities/piece-preuve.entity';
import { User } from '../identity/users/entities/user.entity';
import { SavController } from './sav.controller';
import { SavService } from './sav.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Retour, Produit, Entrepot, PiecePreuve, User]),
    MulterModule.register({ storage: memoryStorage() }),
  ],
  controllers: [SavController],
  providers: [SavService],
  exports: [TypeOrmModule, SavService],
})
export class SavModule {}
