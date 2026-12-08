import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { ExpeditionProduit } from './expedition-produit.entity';

export enum EtapeExpedition {
  DEBUT_EXPEDITION = 'debut_expedition',
  LIVRAISON = 'livraison',
}

export enum StatutExpedition {
  EN_COURS = 'en_cours',
  LIVRE = 'livre',
  VALIDE = 'valide',
  BLOQUE = 'bloque',
}

export interface PhotoPreuveExpedition {
  id?: string;
  uri?: string;
  url?: string;
  type_mime?: string;
  date_capture?: string;
  legendaire?: string;
}

@Entity('expeditions')
export class Expedition {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 120 })
  reference_expedition!: string;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  agent_id?: string | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  entrepot_source_id?: string | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  entrepot_destination_id?: string | null;

  @Index()
  @Column({
    type: 'enum',
    enum: EtapeExpedition,
    enumName: 'etape_expedition_enum',
    default: EtapeExpedition.DEBUT_EXPEDITION,
  })
  etape!: EtapeExpedition;

  @Index()
  @Column({
    type: 'enum',
    enum: StatutExpedition,
    enumName: 'statut_expedition_enum',
    default: StatutExpedition.EN_COURS,
  })
  statut!: StatutExpedition;

  @Column({ type: 'integer', default: 0 })
  quantite_expediee!: number;

  @Column({ type: 'integer', default: 0 })
  quantite_livree!: number;

  @Column({ type: 'integer', default: 0 })
  quantite_brouillon_deduction!: number;

  @Column({ type: 'varchar', length: 120, nullable: true })
  bon_livraison_dolibarr_ref?: string | null;

  @Column({ type: 'text', nullable: true })
  bon_livraison_url?: string | null;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  photos_chargement!: PhotoPreuveExpedition[];

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  photos_livraison!: PhotoPreuveExpedition[];

  @Column({ type: 'double precision', nullable: true })
  latitude_depart?: number;

  @Column({ type: 'double precision', nullable: true })
  longitude_depart?: number;

  @Column({ type: 'double precision', nullable: true })
  precision_gps_depart?: number;

  @Column({ type: 'timestamptz', nullable: true })
  date_depart?: Date;

  @Column({ type: 'double precision', nullable: true })
  latitude_arrivee?: number;

  @Column({ type: 'double precision', nullable: true })
  longitude_arrivee?: number;

  @Column({ type: 'double precision', nullable: true })
  precision_gps_arrivee?: number;

  @Column({ type: 'timestamptz', nullable: true })
  date_arrivee?: Date;

  @Column({ type: 'timestamptz', nullable: true })
  date_livraison?: Date;

  @Column({ type: 'text', nullable: true })
  motif_blocage?: string;

  @OneToMany(() => ExpeditionProduit, (item) => item.expedition)
  produits?: ExpeditionProduit[];

  @CreateDateColumn({ type: 'timestamptz' })
  date_creation!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  date_mise_a_jour!: Date;
}
