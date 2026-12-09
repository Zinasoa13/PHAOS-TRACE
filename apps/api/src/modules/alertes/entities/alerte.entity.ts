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

export enum TypeAnomalie {
  ECART_TRANSFERT_STOCK = 'ECART_TRANSFERT_STOCK',
  ECART_LIVRAISON_COMMANDE = 'ECART_LIVRAISON_COMMANDE',
  INCIDENT_SUIVI_USAGE = 'INCIDENT_SUIVI_USAGE',
}

export interface CreerAlerteEcartTransfertParams {
  transfertId: string;
  quantiteExpediee: number;
  quantiteRecue: number;
  ecartQuantite: number;
  entrepotSourceId?: string;
  entrepotDestinationId?: string;
  motifAnomalie?: string;
  produitId?: string;
  numeroSerie?: string;
  codeQrId?: string;
  controleInventaireId?: string;
  metadata?: Record<string, unknown>;
  notifierSuperadminImmediatement?: boolean;
}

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
  transfert_id?: string;

  @Column({ type: 'integer', nullable: true })
  ecart_quantite?: number;

  @Index()
  @Column({ type: 'boolean', default: false })
  notification_superadmin_envoyee!: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  date_notification_superadmin?: Date;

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

  /**
   * Marque l'alerte comme notifiée en priorité au Superadmin.
   */
  emettreNotificationPrioritaireSuperadmin(dateNotification: Date = new Date()): void {
    this.notification_superadmin_envoyee = true;
    this.date_notification_superadmin = dateNotification;
  }

  /**
   * Clôture l'alerte suite à une régularisation arbitrée par le Superadmin
   * et consigne la date et le procès-verbal / commentaire de traitement.
   */
  marquerCommeTraite(params?: {
    procesVerbal?: string;
    traitePar?: string;
    dateResolution?: Date;
  }): void {
    this.statut = 'resolue';
    this.date_resolution = params?.dateResolution ?? new Date();
    this.metadata = {
      ...(this.metadata ?? {}),
      statutArbitrage: 'REGULARISE',
      procesVerbalRegularisation: params?.procesVerbal,
      traitePar: params?.traitePar,
      dateTraitement: this.date_resolution.toISOString(),
    };
  }

  /**
   * Maintient l'alerte active (`ouverte` ou `en_cours`) dans le registre des contentieux
   * lorsqu'un transfert est définitivement bloqué.
   */
  maintenirAlerteActiveEnLitige(params?: {
    justificationBlocage?: string;
    statutActif?: Extract<StatutAlerte, 'ouverte' | 'en_cours'>;
    traitePar?: string;
  }): void {
    this.gravite = 'grave';
    this.couleur = 'rouge';
    this.statut = params?.statutActif ?? (this.statut === 'en_cours' ? 'en_cours' : 'ouverte');
    this.date_resolution = undefined;
    this.emettreNotificationPrioritaireSuperadmin();
    this.metadata = {
      ...(this.metadata ?? {}),
      statutArbitrage: 'BLOQUE_EN_LITIGE',
      contentieuxActif: true,
      justificationBlocage: params?.justificationBlocage,
      traitePar: params?.traitePar,
    };
  }

  /**
   * Clôture ou fait évoluer le statut de l'alerte.
   */
  mettreAJourStatut(prochainStatut: StatutAlerte, dateResolution?: Date): void {
    this.statut = prochainStatut;
    if (prochainStatut === 'resolue') {
      this.date_resolution = dateResolution ?? new Date();
    } else {
      this.date_resolution = undefined;
    }
  }

  /**
   * Instancie une alerte critique rouge (`ECART_TRANSFERT_STOCK`, gravité `grave`, couleur `rouge`)
   * détaillant les unités manquantes ou surnuméraires constatées lors d'un transfert.
   */
  static creerAlerteEcartTransfert(params: CreerAlerteEcartTransfertParams): Alerte {
    const ecart =
      params.ecartQuantite !== undefined
        ? params.ecartQuantite
        : params.quantiteRecue - params.quantiteExpediee;
    const volume = Math.abs(ecart);
    const sens =
      ecart < 0
        ? 'unites_manquantes'
        : ecart > 0
          ? 'unites_surnumeraires'
          : 'aucun_ecart';

    const detailUnites =
      ecart < 0
        ? `${volume} unité(s) manquante(s) (expédiées : ${params.quantiteExpediee}, reçues : ${params.quantiteRecue})`
        : ecart > 0
          ? `${volume} unité(s) surnuméraire(s) / excédentaire(s) (expédiées : ${params.quantiteExpediee}, reçues : ${params.quantiteRecue})`
          : `Aucun écart (expédiées : ${params.quantiteExpediee}, reçues : ${params.quantiteRecue})`;

    const motifSuffixe = params.motifAnomalie?.trim()
      ? ` — Motif : ${params.motifAnomalie.trim()}`
      : '';

    const alerte = new Alerte();
    alerte.type_anomalie = TypeAnomalie.ECART_TRANSFERT_STOCK;
    alerte.gravite = 'grave';
    alerte.couleur = 'rouge';
    alerte.statut = 'ouverte';
    alerte.transfert_id = params.transfertId;
    alerte.ecart_quantite = ecart;
    alerte.controle_inventaire_id = params.controleInventaireId;
    alerte.code_qr_id = params.codeQrId;
    alerte.numero_serie = params.numeroSerie;
    alerte.produit_id = params.produitId;
    alerte.description = `Écart de transfert détecté sur le dossier ${params.transfertId} : ${detailUnites}.${motifSuffixe}`;
    alerte.metadata = {
      ...(params.metadata ?? {}),
      transfertId: params.transfertId,
      entrepotSourceId: params.entrepotSourceId,
      entrepotDestinationId: params.entrepotDestinationId,
      quantiteExpediee: params.quantiteExpediee,
      quantiteRecue: params.quantiteRecue,
      ecartQuantite: ecart,
      volumeEcart: volume,
      unitesManquantes: ecart < 0 ? volume : 0,
      unitesSurnumeraires: ecart > 0 ? volume : 0,
      sensEcart: sens,
      motifAnomalie: params.motifAnomalie,
      priorite: 'HAUTE_SUPERADMIN',
    };

    if (params.notifierSuperadminImmediatement !== false) {
      alerte.emettreNotificationPrioritaireSuperadmin();
    } else {
      alerte.notification_superadmin_envoyee = false;
    }

    return alerte;
  }
}

export { Alerte as AlerteAnomalie };