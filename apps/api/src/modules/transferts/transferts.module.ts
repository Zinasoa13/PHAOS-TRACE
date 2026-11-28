import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Transfert } from './entities/transfert.entity';
import { Produit } from '../products/entities/produit.entity';
import { Entrepot } from '../entrepots/entities/entrepot.entity';
import { TransfertsService } from './transferts.service';

@Module({
  imports: [TypeOrmModule.forFeature([Transfert, Produit, Entrepot])],
  providers: [TransfertsService],
  exports: [TypeOrmModule, TransfertsService],
})
export class TransfertsModule {}