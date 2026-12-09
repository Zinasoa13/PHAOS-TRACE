import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Garantie } from './entities/garantie.entity';
import { Produit } from '../products/entities/produit.entity';
import { Beneficiaire } from '../beneficiaires/entities/beneficiaire.entity';
import { User } from '../identity/users/entities/user.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Garantie, Produit, Beneficiaire, User]),
  ],
  exports: [TypeOrmModule],
})
export class GarantiesModule {}
