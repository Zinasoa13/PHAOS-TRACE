import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { Expedition } from '../../expeditions/entities/expedition.entity';
import { CommandeProduit } from './commande-produit.entity';
import {
  StatutCommande,
  CODE_STATUT_COMMANDE,
  STATUT_COMMANDE_VERS_CODE,
} from '../enums/commande-expedition.enum';

export { StatutCommande, CODE_STATUT_COMMANDE, STATUT_COMMANDE_VERS_CODE };

@Entity('commandes')
export class Commande {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'varchar', length: 120 })
  reference_dolibarr!: string;

  @Index()
  @Column({ type: 'varchar', length: 120 })
  bon_commande_ref!: string;

  @Index()
  @Column({
    type: 'enum',
    enum: StatutCommande,
    enumName: 'statut_commande_enum',
    default: StatutCommande.VALIDEE,
  })
  statut_commande!: StatutCommande;

  @Index()
  @Column({ type: 'varchar', length: 120 })
  client_tiers_id!: string;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  entrepot_destinataire_id?: string | null;

  @Index()
  @Column({ type: 'timestamptz' })
  date_commande!: Date;

  @OneToMany(() => Expedition, (expedition) => expedition.commande)
  expeditions?: Expedition[];

  @OneToMany(() => CommandeProduit, (item) => item.commande)
  produitsReserves?: CommandeProduit[];

  @CreateDateColumn({ type: 'timestamptz' })
  date_creation!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  date_mise_a_jour!: Date;

  get codeStatut(): 1 | 2 | 3 {
    return STATUT_COMMANDE_VERS_CODE[this.statut_commande];
  }
}