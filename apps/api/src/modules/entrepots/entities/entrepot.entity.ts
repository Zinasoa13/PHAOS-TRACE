import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { Transfert } from '../../transferts/entities/transfert.entity';

@Entity('entrepots')
export class Entrepot {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 100, unique: true })
  code!: string;

  @Column({ type: 'varchar', length: 200 })
  nom!: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  region?: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  district?: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  commune?: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  adresse?: string;

  @Column({ type: 'double precision', nullable: true })
  latitude?: number;

  @Column({ type: 'double precision', nullable: true })
  longitude?: number;

  @Column({ type: 'boolean', default: true })
  est_actif!: boolean;

  @OneToMany(() => Transfert, (transfert) => transfert.entrepotSource)
  transfertsSortants?: Transfert[];

  @OneToMany(() => Transfert, (transfert) => transfert.entrepotDestination)
  transfertsEntrants?: Transfert[];

  @CreateDateColumn({ type: 'timestamptz' })
  date_creation!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  date_mise_a_jour!: Date;
}