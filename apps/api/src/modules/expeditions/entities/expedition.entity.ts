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
import { Commande } from '../../commandes/entities/commande.entity';
import {
  EtapeExpedition,
  StatutExpedition,
} from '../../commandes/enums/commande-expedition.enum';

export { EtapeExpedition, StatutExpedition };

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

  @Index()
  @Column({ type: 'uuid' })
  commande_id!: string;

  @ManyToOne(() => Commande, (commande) => commande.expeditions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'commande_id' })
  commande?: Commande;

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
  quantite_livree!: number;

  @Column({ type: 'integer', default: 0 })
  quantite_brouillon_deduction!: number;

  @Column({ type: 'varchar', length: 120, nullable: true })
  bon_livraison_ref?: string | null;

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

  @CreateDateColumn({ type: 'timestamptz' })
  date_creation!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  date_mise_a_jour!: Date;
}