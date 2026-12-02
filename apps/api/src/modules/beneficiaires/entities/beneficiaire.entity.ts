import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Produit } from '../../products/entities/produit.entity';

export enum StatutAchatMenage {
  VALIDEE = 'validee',
  NON_VALIDEE = 'non_validee',
}

export enum SourceEnergieMenage {
  CHARBON = 'charbon',
  BOIS_DE_CHAUFFE = 'bois_de_chauffe',
  AUTRE = 'autre',
}

@Entity('beneficiaires')
export class Beneficiaire {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'varchar', length: 150, nullable: true })
  district?: string | null;

  @Index()
  @Column({ type: 'varchar', length: 150, nullable: true })
  commune?: string | null;

  @Index()
  @Column({ type: 'varchar', length: 150 })
  nom_chef_menage!: string;

  @Column({ type: 'varchar', length: 30, nullable: true })
  sexe?: string | null;

  @Column({ type: 'integer', nullable: true })
  nombre_personnes?: number | null;

  @Column({ type: 'integer', nullable: true })
  nombre_adultes?: number | null;

  @Column({ type: 'integer', nullable: true })
  nombre_enfants?: number | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  situation_professionnelle?: string | null;

  @Index()
  @Column({ type: 'varchar', length: 50, nullable: true })
  cin?: string | null;

  @Column({ type: 'text', nullable: true })
  adresse?: string | null;

  /** Source d'énergie utilisée par le ménage (charbon, bois de chauffe, autre à préciser). */
  @Index()
  @Column({ type: 'varchar', length: 100, nullable: true })
  source_energie?: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  source_energie_precision?: string | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  produit_id?: string | null;

  @ManyToOne(() => Produit, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'produit_id' })
  produit?: Produit | null;

  // --- Champs de compatibilité import Excel (Tâche 1.3) ---

  @Index()
  @Column({ type: 'varchar', length: 150, nullable: true })
  nom?: string | null;

  @Index()
  @Column({ type: 'varchar', length: 120, nullable: true })
  entreprise?: string | null;

  @Index()
  @Column({ type: 'varchar', length: 50, nullable: true })
  telephone?: string | null;

  @Index()
  @Column({ type: 'varchar', length: 150, nullable: true })
  village?: string | null;

  @Index()
  @Column({ type: 'varchar', length: 150, nullable: true })
  region?: string | null;

  /** Code, référence ou libellé du foyer / ménage. */
  @Index()
  @Column({ type: 'varchar', length: 150, nullable: true })
  menage?: string | null;

  @Column({ type: 'boolean', default: false })
  achat_validee!: boolean;

  @Index()
  @Column({
    type: 'varchar',
    length: 30,
    default: StatutAchatMenage.NON_VALIDEE,
  })
  statut_achat!: StatutAchatMenage;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  lot_import_id?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  date_creation!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  date_mise_a_jour!: Date;
}

export { Beneficiaire as Menage };
