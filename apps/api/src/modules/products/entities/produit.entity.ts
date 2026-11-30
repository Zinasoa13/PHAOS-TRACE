import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  ManyToMany,
  OneToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { LotImport } from '../../imports/entities/lot-import.entity';
import { LotProduit } from './lot-produit.entity';
import { CodeQR, StatutCodeQr } from '../../qr/entities/code-qr.entity/code-qr.entity';
import { ControleInventaire } from '../../inventaire/entities/controle-inventaire.entity';
import { Distribution } from '../../distributions/entities/distribution.entity/distribution.entity';
import { Transfert } from '../../transferts/entities/transfert.entity';
import { Entrepot } from '../../entrepots/entities/entrepot.entity';

export enum StatutConformite {
  EN_ATTENTE = 'en_attente',
  CONFORME = 'conforme',
  VALIDE = 'valide',
  NON_CONFORME = 'non_conforme',
  NON_CONFORME_MINEUR = 'non_conforme_mineur',
  NON_CONFORME_MAJEUR = 'non_conforme_majeur',
}

export enum StatutStock {
  EN_ATTENTE = 'en_attente',
  EN_STOCK = 'en_stock',
  EN_TRANSIT = 'en_transit',
  BLOQUE = 'bloque',
  DISTRIBUE = 'distribue',
  REFORME = 'reforme',
}

@Entity('produits')
export class Produit {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 100, unique: true })
  numero_serie!: string;

  /** Identifiant métier du produit (segment unique du numéro de série). */
  @Index()
  @Column({ type: 'varchar', length: 100, nullable: true })
  id_produit?: string;

  /** Code court de l'entreprise propriétaire (ex: PHAOS, FBA). */
  @Column({ type: 'varchar', length: 100, nullable: true })
  entreprise?: string;

  @Index()
  @Column({ type: 'varchar', length: 100, nullable: true })
  reference_lot?: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  categorie?: string;

  @Column({ type: 'varchar', length: 100 })
  modele!: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  combustible?: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  materiau?: string;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: {
      to: (value?: number) => value,
      from: (value?: string | number) => (value !== null && value !== undefined ? parseFloat(value as string) : undefined),
    },
  })
  prix_indicatif?: number;

  @Column({ type: 'float', nullable: true })
  masse?: number;

  @Column({ type: 'float', nullable: true })
  rendement?: number;

  @Column({ type: 'float', nullable: true })
  economie_combustible?: number;

  @Column({ type: 'varchar', length: 100, nullable: true })
  dimensions?: string;

  /** Chambre de combustion (ex: « Chambre secondaire »). */
  @Column({ type: 'varchar', length: 150, nullable: true })
  chambre_combustion?: string;

  /** Épaisseur de l'insert en millimètres. */
  @Column({ type: 'float', nullable: true })
  epaisseur_insert?: number;

  /** Épaisseur de la coque en millimètres. */
  @Column({ type: 'float', nullable: true })
  epaisseur_coque?: number;

  /** Hauteur de pose de la marmite en millimètres. */
  @Column({ type: 'float', nullable: true })
  hauteur_pose_marmite?: number;

  /** Durée de vie estimée (ex: « 5 ans »). */
  @Column({ type: 'varchar', length: 100, nullable: true })
  duree_vie?: string;

  /** Nombre d'unités représentées par cette ligne produit. */
  @Column({ type: 'integer', default: 1 })
  unites!: number;

  @Column({
    type: 'enum',
    enum: StatutConformite,
    enumName: 'statut_conformite_enum',
    default: StatutConformite.EN_ATTENTE,
  })
  statut_conformite!: StatutConformite;

  @Column({ type: 'float', nullable: true })
  score_risque?: number;

  @Column({ type: 'text', array: true, nullable: true })
  motifs_non_conformite?: string[];

  @Column({
    type: 'enum',
    enum: StatutStock,
    enumName: 'statut_stock_enum',
    default: StatutStock.EN_ATTENTE,
  })
  statut_stock!: StatutStock;

  @Column({ type: 'integer', default: 0 })
  unites_en_transit!: number;

  /** Indique si le produit est verrouillé suite à un transfert bloqué en litige. */
  @Index()
  @Column({ type: 'boolean', default: false })
  en_litige_transfert!: boolean;

  /** Motif ou référence du litige de transfert verrouillant le produit. */
  @Column({ type: 'text', nullable: true })
  motif_litige_transfert?: string;

  // Entrepôt courant auquel le produit est rattaché
  @Index()
  @Column({ type: 'uuid', nullable: true })
  entrepot_id?: string;

  @ManyToOne(() => Entrepot, (entrepot) => entrepot.produits, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'entrepot_id' })
  entrepot?: Entrepot;

  // Clé étrangère et relation vers LotImport
  @Index()
  @Column({ type: 'uuid', nullable: true })
  lot_import_id?: string;

  @ManyToOne(() => LotImport, (lot) => lot.produits, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'lot_import_id' })
  lotImport?: LotImport;

  // Clé étrangère et relation vers LotProduit
  @Index()
  @Column({ type: 'uuid', nullable: true })
  lot_produit_id?: string;

  @ManyToOne(() => LotProduit, (lot) => lot.produits, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'lot_produit_id' })
  lotProduit?: LotProduit;

  // Contrôles d'inventaire associés à ce produit (Tâche 5.1)
  @ManyToMany(() => ControleInventaire, (controle) => controle.produits)
  controlesInventaire?: ControleInventaire[];

  // Transferts logistiques associés à ce produit (Tâche 8.1)
  @ManyToMany(() => Transfert, (transfert) => transfert.produits)
  transferts?: Transfert[];

  // Identifiant Dolibarr (Tâche 3.3) — null tant que la fiche n'a pas été synchronisée
  @Index()
  @Column({ type: 'varchar', length: 100, nullable: true })
  id_produit_dolibarr?: string;

  // Clé étrangère et relation vers CodeQR actif (Tâches 3.2 & 4.3)
  @Index()
  @Column({ type: 'uuid', nullable: true })
  code_qr_id?: string;

  @OneToOne(() => CodeQR, (codeQr) => codeQr.produit, {
    nullable: true,
  })
  @JoinColumn({ name: 'code_qr_id' })
  codeQr?: CodeQR;

  @OneToOne(() => Distribution, (distribution) => distribution.produit)
  distribution?: Distribution;

  /**
   * Rattache le produit à l'entrepôt destination, passe son statut à `en_stock`
   * et solde `unites_en_transit` à `0` lors de la validation d'un transfert.
   */
  rattacherAEntrepotEnStock(entrepotId: string): void {
    this.entrepot_id = entrepotId;
    this.statut_stock = StatutStock.EN_STOCK;
    this.unites_en_transit = 0;
  }

  /**
   * Verrouille le produit suite à un transfert bloqué : empêche toute distribution
   * ou remise en circulation tant que le litige n'est pas formellement levé.
   */
  verrouillerEnLitigeTransfert(motif?: string): void {
    this.en_litige_transfert = true;
    this.statut_stock = StatutStock.BLOQUE;
    this.unites_en_transit = 0;
    if (motif?.trim()) {
      this.motif_litige_transfert = motif.trim();
    }
  }

  /**
   * Lève le verrouillage de litige sur le produit après résolution formelle.
   */
  leverLitigeTransfert(prochainStatutStock: StatutStock = StatutStock.EN_STOCK): void {
    this.en_litige_transfert = false;
    this.motif_litige_transfert = undefined;
    if (this.statut_stock === StatutStock.BLOQUE) {
      this.statut_stock = prochainStatutStock;
    }
  }

  /**
   * Tâche 4.2 & 8.7 — Contrôle d'inaccessibilité en cas de QR code bloqué
   * ou de produit verrouillé suite à un transfert bloqué.
   */
  get estBloque(): boolean {
    return (
      this.codeQr?.statut === StatutCodeQr.BLOQUE ||
      this.en_litige_transfert === true ||
      this.statut_stock === StatutStock.BLOQUE
    );
  }

  /**
   * Vérifie formellement si le produit peut être distribué ou transféré.
   * Lève une exception si le produit est en litige de transfert ou si son QR code est bloqué.
   */
  verifierEligibiliteDistributionOuTransfert(): boolean {
    if (this.en_litige_transfert || this.statut_stock === StatutStock.BLOQUE) {
      throw new Error(
        `Opération interdite : le produit "${this.numero_serie}" est verrouillé suite à un transfert bloqué en litige${this.motif_litige_transfert ? ` (${this.motif_litige_transfert})` : ''}.`,
      );
    }

    if (this.codeQr?.statut === StatutCodeQr.BLOQUE) {
      throw new Error(
        `Opération interdite : le produit "${this.numero_serie}" est associé à un QR code bloqué suite à un incident critique.`,
      );
    }

    return true;
  }

  /**
   * Indicateur booléen d'éligibilité pour les interfaces et workflows.
   */
  peutEtreDistribueOuTransfere(): boolean {
    if (
      this.en_litige_transfert ||
      this.statut_stock === StatutStock.BLOQUE ||
      this.codeQr?.statut === StatutCodeQr.BLOQUE
    ) {
      return false;
    }
    return true;
  }

  @CreateDateColumn({ type: 'timestamptz' })
  date_creation!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  date_mise_a_jour!: Date;

  // Alias / Accesseurs de commodité
  get entrepotId(): string | undefined {
    return this.entrepot_id;
  }
  set entrepotId(value: string | undefined) {
    this.entrepot_id = value;
  }

  get numeroSerie(): string {
    return this.numero_serie;
  }
  set numeroSerie(value: string) {
    this.numero_serie = value;
  }

  get referenceLot(): string | undefined {
    return this.reference_lot;
  }
  set referenceLot(value: string | undefined) {
    this.reference_lot = value;
  }

  get prixIndicatif(): number | undefined {
    return this.prix_indicatif;
  }
  set prixIndicatif(value: number | undefined) {
    this.prix_indicatif = value;
  }

  get economieCombustible(): number | undefined {
    return this.economie_combustible;
  }
  set economieCombustible(value: number | undefined) {
    this.economie_combustible = value;
  }

  get statutConformite(): StatutConformite {
    return this.statut_conformite;
  }
  set statutConformite(value: StatutConformite) {
    this.statut_conformite = value;
  }

  get statutStock(): StatutStock {
    return this.statut_stock;
  }
  set statutStock(value: StatutStock) {
    this.statut_stock = value;
  }

  get unitesEnTransit(): number {
    return this.unites_en_transit;
  }
  set unitesEnTransit(value: number) {
    this.unites_en_transit = value;
  }

  get lotImportId(): string | undefined {
    return this.lot_import_id;
  }
  set lotImportId(value: string | undefined) {
    this.lot_import_id = value;
  }

  get lotProduitId(): string | undefined {
    return this.lot_produit_id;
  }
  set lotProduitId(value: string | undefined) {
    this.lot_produit_id = value;
  }

  get scoreRisque(): number | undefined {
    return this.score_risque;
  }
  set scoreRisque(value: number | undefined) {
    this.score_risque = value;
  }

  get motifsNonConformite(): string[] | undefined {
    return this.motifs_non_conformite;
  }
  set motifsNonConformite(value: string[] | undefined) {
    this.motifs_non_conformite = value;
  }

  get codeQrId(): string | undefined {
    return this.code_qr_id;
  }
  set codeQrId(value: string | undefined) {
    this.code_qr_id = value;
  }

  get idProduitDolibarr(): string | undefined {
    return this.id_produit_dolibarr;
  }
  set idProduitDolibarr(value: string | undefined) {
    this.id_produit_dolibarr = value;
  }

  get dateCreation(): Date {
    return this.date_creation;
  }
  set dateCreation(value: Date) {
    this.date_creation = value;
  }

  get dateMiseAJour(): Date {
    return this.date_mise_a_jour;
  }
  set dateMiseAJour(value: Date) {
    this.date_mise_a_jour = value;
  }
}