import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  ManyToMany,
  OneToMany,
  JoinColumn,
  JoinTable,
  Index,
} from 'typeorm';
import { Entrepot } from './entrepot.entity';
import { Produit } from '../../products/entities/produit.entity';
import { PiecePreuve } from './piece-preuve.entity';

export enum ScoreRisqueControle {
  VERT = 'vert',
  ORANGE = 'orange',
  ROUGE = 'rouge',
}

export enum StatutControleInventaire {
  SOUMIS = 'soumis',
  CONFORME = 'conforme',
  ANOMALIE = 'anomalie',
  RESOLU = 'resolu',
}

@Entity('controles_inventaire')
export class ControleInventaire {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'varchar', length: 100 })
  type_controle!: string;

  @Column({ type: 'varchar', length: 255 })
  lieu_entrepot!: string;

  @Column({ type: 'varchar', length: 150 })
  nom_responsable!: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  contact_responsable?: string;

  @Column({ type: 'double precision', nullable: true })
  latitude?: number;

  @Column({ type: 'double precision', nullable: true })
  longitude?: number;

  @Index()
  @Column({
    type: 'enum',
    enum: ScoreRisqueControle,
    enumName: 'score_risque_controle_enum',
    default: ScoreRisqueControle.VERT,
  })
  score_risque!: ScoreRisqueControle;

  @Index()
  @Column({
    type: 'enum',
    enum: StatutControleInventaire,
    enumName: 'statut_controle_inventaire_enum',
    default: StatutControleInventaire.SOUMIS,
  })
  statut!: StatutControleInventaire;

  @Column({ type: 'varchar', length: 60, nullable: true })
  decision_resolution?: string;

  @Column({ type: 'text', nullable: true })
  commentaire_resolution?: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  resolu_par?: string;

  @Column({ type: 'timestamptz', nullable: true })
  date_resolution?: Date;

  @Index()
  @Column({ type: 'uuid' })
  entrepot_id!: string;

  @ManyToOne(() => Entrepot, (entrepot) => entrepot.controlesInventaire, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'entrepot_id' })
  entrepot!: Entrepot;

  @ManyToMany(() => Produit, (produit) => produit.controlesInventaire)
  @JoinTable({
    name: 'controles_inventaire_produits',
    joinColumn: {
      name: 'controle_inventaire_id',
      referencedColumnName: 'id',
    },
    inverseJoinColumn: {
      name: 'produit_id',
      referencedColumnName: 'id',
    },
  })
  produits?: Produit[];

  @OneToMany(() => PiecePreuve, (piece) => piece.controleInventaire)
  piecesPreuve?: PiecePreuve[];

  @CreateDateColumn({ type: 'timestamptz' })
  date_creation!: Date;
}