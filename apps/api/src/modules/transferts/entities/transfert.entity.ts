import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  ManyToMany,
  JoinColumn,
  JoinTable,
  Index,
} from 'typeorm';
import { Entrepot } from '../../entrepots/entities/entrepot.entity';
import { Produit } from '../../products/entities/produit.entity';
import {
  StatutTransfert,
  estTransitionTransfertAutorisee,
} from '../enums/statut-transfert.enum';

@Entity('transferts')
export class Transfert {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  entrepot_source_id!: string;

  @ManyToOne(() => Entrepot, (entrepot) => entrepot.transfertsSortants, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'entrepot_source_id' })
  entrepotSource!: Entrepot;

  @Index()
  @Column({ type: 'uuid' })
  entrepot_destination_id!: string;

  @ManyToOne(() => Entrepot, (entrepot) => entrepot.transfertsEntrants, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'entrepot_destination_id' })
  entrepotDestination!: Entrepot;

  @Index()
  @Column({
    type: 'enum',
    enum: StatutTransfert,
    enumName: 'statut_transfert_enum',
    default: StatutTransfert.INITIE,
  })
  statut!: StatutTransfert;

  @Column({ type: 'integer', default: 0 })
  quantite_expediee!: number;

  @Column({ type: 'integer', default: 0 })
  quantite_recue!: number;

  @Column({ type: 'integer', default: 0 })
  quantite_brouillon_deduction!: number;

  @Column({ type: 'double precision', nullable: true })
  latitude_expedition?: number;

  @Column({ type: 'double precision', nullable: true })
  longitude_expedition?: number;

  @Column({ type: 'timestamptz', nullable: true })
  date_expedition?: Date;

  @Column({ type: 'double precision', nullable: true })
  latitude_reception?: number;

  @Column({ type: 'double precision', nullable: true })
  longitude_reception?: number;

  @Column({ type: 'timestamptz', nullable: true })
  date_reception?: Date;

  /**
   * URLs des photos du chargement (prises lors de la déclaration de départ).
   * Stockées sous forme de tableau JSONB.
   */
  @Column({ type: 'jsonb', nullable: true, default: [] })
  photos_chargement?: string[];

  /**
   * URL de la photo du bon d'enlèvement signé (nullable : certains transferts
   * initiés en interne n'ont pas de bon papier).
   */
  @Column({ type: 'varchar', nullable: true })
  photo_bon_enlevement?: string;

  @ManyToMany(() => Produit, (produit) => produit.transferts)
  @JoinTable({
    name: 'transfert_produits',
    joinColumn: { name: 'transfert_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'produit_id', referencedColumnName: 'id' },
  })
  produits?: Produit[];

  @CreateDateColumn({ type: 'timestamptz' })
  date_creation!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  date_mise_a_jour!: Date;

  /**
   * Valide et applique une transition de statut selon la machine à états.
   */
  transitionnerVers(prochainStatut: StatutTransfert): void {
    if (!estTransitionTransfertAutorisee(this.statut, prochainStatut)) {
      throw new Error(
        `Transition de statut interdite pour le transfert ${this.id}: "${this.statut}" -> "${prochainStatut}".`,
      );
    }
    this.statut = prochainStatut;
  }
}