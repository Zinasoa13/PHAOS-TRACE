import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Vente } from './entities/vente.entity';
import { VenteProduit } from './entities/vente-produit.entity';
import { Beneficiaire } from '../beneficiaires/entities/beneficiaire.entity';
import { PiecePreuve } from '../inventaire/entities/piece-preuve.entity';
import { Produit } from '../products/entities/produit.entity';
import { CodeQR } from '../qr/entities/code-qr.entity';
import { User } from '../identity/users/entities/user.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Vente,
      VenteProduit,
      Beneficiaire,
      PiecePreuve,
      Produit,
      CodeQR,
      User,
    ]),
  ],
  exports: [TypeOrmModule],
})
export class VentesModule {}
