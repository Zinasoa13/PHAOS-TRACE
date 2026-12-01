import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Abonnement } from './entities/abonnement.entity';
import { User } from '../identity/users/entities/user.entity';
import { AbonnementsRepository } from './abonnements.repository';
import { AbonnementsService } from './abonnements/abonnements.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Abonnement, User]),
    EventEmitterModule,
  ],
  providers: [AbonnementsRepository, AbonnementsService],
  exports: [TypeOrmModule, AbonnementsRepository, AbonnementsService],
})
export class AbonnementsModule {}
