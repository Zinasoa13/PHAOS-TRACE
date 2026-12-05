import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Entrepot } from './entities/entrepot.entity';
import { Produit } from '../products/entities/produit.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { EntrepotsService } from './entrepots/entrepots.service';
import { EntrepotsController } from './entrepots/entrepots.controller';
import { DolibarrModule } from '../dolibarr/dolibarr.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Entrepot, Produit, Organization]),
    DolibarrModule,
  ],
  providers: [EntrepotsService],
  controllers: [EntrepotsController],
  exports: [TypeOrmModule, EntrepotsService],
})
export class EntrepotsModule {}
