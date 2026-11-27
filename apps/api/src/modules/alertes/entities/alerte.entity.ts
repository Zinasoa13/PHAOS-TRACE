import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

export type GraviteAlerte = 'faible' | 'moyenne' | 'grave';
export type CouleurAlerte = 'vert' | 'orange' | 'rouge';
export type StatutAlerte = 'ouverte' | 'en_cours' | 'resolue';

@Entity('alertes')
export class Alerte {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'varchar', length: 120 })
  type_anomalie!: string;

  @Index()
  @Column({ type: 'varchar', length: 30, default: 'moyenne' })
  gravite!: GraviteAlerte;

  @Index()
  @Column({ type: 'varchar', length: 20, default: 'orange' })
  couleur!: CouleurAlerte;

  @Index()
  @Column({ type: 'varchar', length: 30, default: 'ouverte' })
  statut!: StatutAlerte;

  @Column({ type: 'text' })
  description!: string;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  controle_inventaire_id?: string;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  code_qr_id?: string;

  @Index()
  @Column({ type: 'varchar', length: 100, nullable: true })
  numero_serie?: string;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  produit_id?: string;

  @Column({ type: 'jsonb', nullable: true })
  metadata?: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  date_detection!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  date_resolution?: Date;
}