import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Commande } from './commande.entity';
import { Produit } from '../../products/entities/produit.entity';
import { CodeQR } from '../../qr/entities/code-qr.entity';

@Entity('commande_produits')
@Index(['commande_id', 'produit_id'], { unique: true })
export class CommandeProduit {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  commande_id!: string;

  @ManyToOne(() => Commande, (commande) => commande.produitsReserves, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'commande_id' })
  commande?: Commande;

  @Index()
  @Column({ type: 'uuid' })
  produit_id!: string;

  @ManyToOne(() => Produit, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'produit_id' })
  produit?: Produit;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  code_qr_id?: string;

  @ManyToOne(() => CodeQR, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'code_qr_id' })
  codeQr?: CodeQR;

  @Column({ type: 'integer', default: 1 })
  quantite_reservee!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  date_reservation!: Date;
}