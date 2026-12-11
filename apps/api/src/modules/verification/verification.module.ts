import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AlerteAnomalie } from '../qr/entities/alerte-anomalie.entity';
import { VenteProduit } from '../ventes/entities/vente-produit.entity';
import { Distribution } from '../distributions/entities/distribution.entity/distribution.entity';
import { Retour } from '../sav/entities/retour.entity';
import { Rebut } from '../sav/entities/rebut.entity';
import { VerificationController } from './verification.controller';
import { VerificationService } from './verification.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      VenteProduit,
      Distribution,
      Retour,
      Rebut,
      AlerteAnomalie,
    ]),
  ],
  controllers: [VerificationController],
  providers: [VerificationService],
  exports: [VerificationService],
})
export class VerificationModule {}
