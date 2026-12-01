import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Entrepot } from './entities/entrepot.entity';
import { Produit } from '../products/entities/produit.entity';
import { EntrepotsService } from './entrepots/entrepots.service';
import { EntrepotsController } from './entrepots/entrepots.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Entrepot, Produit])],
  providers: [EntrepotsService],
  controllers: [EntrepotsController],
  exports: [TypeOrmModule, EntrepotsService],
})
export class EntrepotsModule {}
