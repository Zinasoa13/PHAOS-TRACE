import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Organization } from './entities/organization.entity';
import { CompanyProfile } from './entities/company-profile.entity';
import { MinistryProfile } from './entities/ministry-profile.entity';
import { DonorProfile } from './entities/donor-profile.entity';
import { OrganizationsService } from './organizations.service';
import { OrganizationsController } from './organizations.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Organization,
      CompanyProfile,
      MinistryProfile,
      DonorProfile,
    ]),
  ],
  controllers: [OrganizationsController],
  providers: [OrganizationsService],
  exports: [OrganizationsService],
})
export class OrganizationsModule {}
