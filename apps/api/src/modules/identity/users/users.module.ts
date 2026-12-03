import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { RolesModule } from '../roles/roles.module';
import { OrganizationsModule } from '../../organizations/organizations.module';
import { ProjetsModule } from '../../projets/projets.module';
import { DolibarrModule } from '../../dolibarr/dolibarr.module';
import { AbonnementsModule } from '../../abonnements/abonnements.module';
import { MailModule } from '../../mail/mail.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    EventEmitterModule,
    RolesModule,
    OrganizationsModule,
    ProjetsModule,
    DolibarrModule,
    AbonnementsModule,
    MailModule,
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
