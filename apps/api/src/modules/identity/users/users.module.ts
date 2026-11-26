import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { RolesModule } from '../roles/roles.module';
import { OrganizationsModule } from '../../organizations/organizations.module';
import { DolibarrModule } from '../../dolibarr/dolibarr.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    RolesModule,
    OrganizationsModule,
    DolibarrModule,
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
