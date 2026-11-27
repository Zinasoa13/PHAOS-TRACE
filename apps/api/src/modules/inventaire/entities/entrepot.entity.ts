import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { ControleInventaire } from './controle-inventaire.entity';

@Entity('entrepots')
export class Entrepot {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'varchar', length: 150 })
  nom!: string;

  @Column({ type: 'varchar', length: 255 })
  libelle_lieu!: string;

  @Column({ type: 'double precision' })
  latitude!: number;

  @Column({ type: 'double precision' })
  longitude!: number;

  @Column({ type: 'varchar', length: 150, nullable: true })
  nom_contact?: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  telephone_contact?: string;

  @OneToMany(() => ControleInventaire, (controle) => controle.entrepot)
  controlesInventaire?: ControleInventaire[];

  @CreateDateColumn({ type: 'timestamptz' })
  date_creation!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  date_mise_a_jour!: Date;
}