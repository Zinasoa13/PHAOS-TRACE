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

  /**
   * Écart de quantité constaté (quantite_recue - quantite_expediee) :
   * négatif = unités manquantes, positif = unités surnuméraires, 0 = conforme.
   */
  @Column({ type: 'integer', nullable: true })
  ecart_quantite?: number;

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
   * Date de validation finale du transfert (clôture nominale, régularisée ou bloquée).
   */
  @Column({ type: 'timestamptz', nullable: true })
  date_validation?: Date;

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

  /**
   * URLs des photos de déchargement (prises lors de la déclaration de réception).
   * Stockées sous forme de tableau JSONB.
   */
  @Column({ type: 'jsonb', nullable: true, default: [] })
  photos_dechargement?: string[];

  /**
   * Identifiants ou références des produits effectivement scannés/reçus à l'arrivée.
   */
  @Column({ type: 'jsonb', nullable: true, default: [] })
  produits_recus_ids?: string[];

  /**
   * Commentaire d'instruction ou de résolution renseigné par le Superadmin.
   */
  @Column({ type: 'text', nullable: true })
  commentaire_resolution?: string;

  /**
   * Procès-verbal de régularisation rédigé lors de l'arbitrage d'une anomalie.
   */
  @Column({ type: 'text', nullable: true })
  proces_verbal_regularisation?: string;

  /**
   * Motif explicatif renseigné lors de la déclaration d'une anomalie d'écart ou d'un blocage.
   */
  @Column({ type: 'text', nullable: true })
  motif_anomalie?: string;

  /**
   * Identifiant ou nom du Superadmin ayant statué (validé, anomalie, régularisé ou bloqué).
   */
  @Column({ type: 'varchar', length: 150, nullable: true })
  valide_par?: string;

  @ManyToMany(() => Produit, (produit) => produit.transferts)
  @JoinTable({
    name: 'transfert_produits',
    joinColumn: { name: 'transfert_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'produit_id', referencedColumnName: 'id' },
  })
  produits?: Produit[];

  @ManyToMany(() => Produit)
  @JoinTable({
    name: 'transfert_produits_recus',
    joinColumn: { name: 'transfert_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'produit_id', referencedColumnName: 'id' },
  })
  produitsRecus?: Produit[];

  @CreateDateColumn({ type: 'timestamptz' })
  date_creation!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  date_mise_a_jour!: Date;

  /**
   * Calcule le delta entre quantité reçue et quantité expédiée.
   */
  calculerEcart(): number {
    return (this.quantite_recue ?? 0) - (this.quantite_expediee ?? 0);
  }

  /**
   * Indique si une divergence de quantité existe entre expédition et réception.
   */
  aEcartQuantite(): boolean {
    return this.calculerEcart() !== 0;
  }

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

  /**
   * Enregistre la réception provisoire en brouillon sans modifier le stock définitif.
   */
  enregistrerReceptionBrouillon(params: {
    quantiteRecue: number;
    latitudeReception?: number;
    longitudeReception?: number;
    dateReception?: Date;
    photosDechargement?: string[];
    produitsRecusIds?: string[];
    produitsRecus?: Produit[];
  }): void {
    this.transitionnerVers(StatutTransfert.RECEPTION_BROUILLON);
    this.quantite_recue = params.quantiteRecue;
    this.quantite_brouillon_deduction = params.quantiteRecue;
    this.ecart_quantite = params.quantiteRecue - (this.quantite_expediee ?? 0);

    if (params.latitudeReception !== undefined) {
      this.latitude_reception = params.latitudeReception;
    }
    if (params.longitudeReception !== undefined) {
      this.longitude_reception = params.longitudeReception;
    }
    this.date_reception = params.dateReception ?? new Date();

    if (params.photosDechargement !== undefined) {
      this.photos_dechargement = params.photosDechargement;
    }
    if (params.produitsRecusIds !== undefined) {
      this.produits_recus_ids = params.produitsRecusIds;
    }
    if (params.produitsRecus !== undefined) {
      this.produitsRecus = params.produitsRecus;
    }
  }

  /**
   * Valide définitivement un transfert lorsque quantite_expediee === quantite_recue
   * et que le dossier est en reception_brouillon.
   */
  validerTransfert(params?: {
    validePar?: string;
    commentaireResolution?: string;
    dateValidation?: Date;
  }): void {
    if (this.statut !== StatutTransfert.RECEPTION_BROUILLON) {
      throw new Error(
        `Validation impossible pour le transfert ${this.id} : statut actuel "${this.statut}" (attendu "${StatutTransfert.RECEPTION_BROUILLON}").`,
      );
    }

    if (this.quantite_expediee !== this.quantite_recue) {
      throw new Error(
        `Validation nominale impossible pour le transfert ${this.id} : écart détecté (expédié=${this.quantite_expediee}, reçu=${this.quantite_recue}).`,
      );
    }

    this.transitionnerVers(StatutTransfert.VALIDE);
    this.ecart_quantite = 0;
    this.quantite_brouillon_deduction = 0;
    this.date_validation = params?.dateValidation ?? new Date();

    if (params?.validePar !== undefined) {
      this.valide_par = params.validePar;
    }
    if (params?.commentaireResolution !== undefined) {
      this.commentaire_resolution = params.commentaireResolution;
    }
  }

  /**
   * Bascule le transfert vers l'état ANOMALIE tout en conservant l'écart,
   * le motif et les informations de décision, sans appliquer de mouvement de stock définitif.
   */
  declarerAnomalieEcart(params: {
    motifAnomalie?: string;
    commentaireResolution?: string;
    validePar?: string;
    dateValidation?: Date;
  }): number {
    const ecart = this.calculerEcart();
    if (ecart === 0) {
      throw new Error(
        `Déclaration d'anomalie d'écart impossible pour le transfert ${this.id} : aucun écart détecté (expédié=${this.quantite_expediee}, reçu=${this.quantite_recue}).`,
      );
    }

    this.transitionnerVers(StatutTransfert.ANOMALIE);
    this.ecart_quantite = ecart;
    this.date_validation = params.dateValidation ?? new Date();

    const motifNettoye = params.motifAnomalie?.trim();
    if (motifNettoye) {
      this.motif_anomalie = motifNettoye;
    } else if (!this.motif_anomalie) {
      const volume = Math.abs(ecart);
      this.motif_anomalie =
        ecart < 0
          ? `Écart de stock : ${volume} unité(s) manquante(s) à la réception.`
          : `Écart de stock : ${volume} unité(s) surnuméraire(s) constatée(s) à la réception.`;
    }

    if (params.commentaireResolution !== undefined) {
      this.commentaire_resolution = params.commentaireResolution;
    }
    if (params.validePar !== undefined) {
      this.valide_par = params.validePar;
    }

    return ecart;
  }

  /**
   * Arbitre un transfert en anomalie par régularisation : enregistre le procès-verbal
   * de régularisation, solde le transit brouillon et passe le transfert à VALIDE.
   */
  regulariserTransfert(params: {
    procesVerbalRegularisation: string;
    quantiteRetenue?: number;
    commentaireResolution?: string;
    validePar?: string;
    dateValidation?: Date;
  }): void {
    if (this.statut !== StatutTransfert.ANOMALIE) {
      throw new Error(
        `Régularisation impossible pour le transfert ${this.id} : statut actuel "${this.statut}" (attendu "${StatutTransfert.ANOMALIE}").`,
      );
    }

    const pvNettoye = params.procesVerbalRegularisation?.trim();
    if (!pvNettoye) {
      throw new Error(
        `Le procès-verbal de régularisation est obligatoire pour régulariser le transfert ${this.id}.`,
      );
    }

    if (params.quantiteRetenue !== undefined) {
      this.quantite_recue = params.quantiteRetenue;
    }

    this.proces_verbal_regularisation = pvNettoye;
    this.ecart_quantite = 0;
    this.quantite_brouillon_deduction = 0;
    this.date_validation = params.dateValidation ?? new Date();

    if (params.commentaireResolution !== undefined) {
      this.commentaire_resolution = params.commentaireResolution.trim() || pvNettoye;
    } else if (!this.commentaire_resolution) {
      this.commentaire_resolution = pvNettoye;
    }

    if (params.validePar !== undefined) {
      this.valide_par = params.validePar;
    }

    this.transitionnerVers(StatutTransfert.VALIDE);
  }

  /**
   * Arbitre un transfert en anomalie par blocage définitif : passe le statut à BLOQUE
   * et conserve la justification du blocage.
   */
  bloquerTransfert(params: {
    justification: string;
    commentaireResolution?: string;
    validePar?: string;
    dateValidation?: Date;
  }): void {
    if (this.statut !== StatutTransfert.ANOMALIE) {
      throw new Error(
        `Blocage impossible pour le transfert ${this.id} : statut actuel "${this.statut}" (attendu "${StatutTransfert.ANOMALIE}").`,
      );
    }

    const justificationNettoyee = params.justification?.trim();
    if (!justificationNettoyee) {
      throw new Error(
        `Une justification textuelle est obligatoire pour bloquer définitivement le transfert ${this.id}.`,
      );
    }

    this.motif_anomalie = justificationNettoyee;
    this.date_validation = params.dateValidation ?? new Date();

    if (params.commentaireResolution !== undefined) {
      this.commentaire_resolution = params.commentaireResolution.trim() || justificationNettoyee;
    } else if (!this.commentaire_resolution) {
      this.commentaire_resolution = justificationNettoyee;
    }

    if (params.validePar !== undefined) {
      this.valide_par = params.validePar;
    }

    this.transitionnerVers(StatutTransfert.BLOQUE);
  }
}