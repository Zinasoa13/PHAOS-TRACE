import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Distribution } from './distributions/entities/distribution.entity/distribution.entity';
import { Produit } from './products/entities/produit.entity';
import { PiecePreuve } from './inventaire/entities/piece-preuve.entity';
import { DistributionsController } from './distributions/distributions.controller';
import { DistributionsService } from './distributions/distributions.service';
import { RolesGuard } from '../common/guards/roles.guard';

@Module({
  imports: [TypeOrmModule.forFeature([Distribution, Produit, PiecePreuve])],
  controllers: [DistributionsController],
  providers: [DistributionsService, RolesGuard],
  exports: [TypeOrmModule, DistributionsService],
})
export class DistributionsModule {}
