import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Abonnement } from './entities/abonnement.entity';
import { AbonnementsRepository } from './abonnements.repository';
import { AbonnementsService } from './abonnements/abonnements.service';

@Module({
  imports: [TypeOrmModule.forFeature([Abonnement])],
  providers: [AbonnementsRepository, AbonnementsService],
  exports: [TypeOrmModule, AbonnementsRepository, AbonnementsService],
})
export class AbonnementsModule {}
