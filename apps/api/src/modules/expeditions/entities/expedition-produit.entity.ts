import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Expedition } from './expedition.entity';
import { Produit } from '../../products/entities/produit.entity';
import { CodeQR } from '../../qr/entities/code-qr.entity';

@Entity('expedition_produits')
@Index(['expedition_id', 'produit_id'], { unique: true })
export class ExpeditionProduit {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  expedition_id!: string;

  @ManyToOne(() => Expedition, (expedition) => expedition.produits, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'expedition_id' })
  expedition?: Expedition;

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
  code_qr_id?: string | null;

  @ManyToOne(() => CodeQR, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'code_qr_id' })
  codeQr?: CodeQR | null;

  @Column({ type: 'integer', default: 1 })
  quantite!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  date_association!: Date;
}
