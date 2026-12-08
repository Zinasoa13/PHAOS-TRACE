import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import {
  Alerte,
  CouleurAlerte,
  CreerAlerteEcartTransfertParams,
  GraviteAlerte,
  StatutAlerte,
  TypeAnomalie,
} from '../entities/alerte.entity';

export interface CreerAlerteInput {
  type_anomalie: string;
  gravite: GraviteAlerte;
  couleur: CouleurAlerte;
  description: string;
  transfert_id?: string;
  ecart_quantite?: number;
  controle_inventaire_id?: string;
  code_qr_id?: string;
  numero_serie?: string;
  produit_id?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AlertesService {
  private readonly logger = new Logger(AlertesService.name);

  constructor(
    @InjectRepository(Alerte)
    private readonly alerteRepository: Repository<Alerte>,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async creerAlerte(input: CreerAlerteInput): Promise<Alerte> {
    const alerte = this.alerteRepository.create({
      ...input,
      statut: 'ouverte',
      date_detection: new Date(),
    });

    const enregistree = await this.alerteRepository.save(alerte);

    if (enregistree.couleur === 'rouge') {
      this.logger.warn(
        `ALERTE ROUGE [${enregistree.id}] (${enregistree.type_anomalie}) : ${enregistree.description}`,
      );
      this.eventEmitter.emit('alerte.rouge.created', enregistree);
    } else {
      this.eventEmitter.emit('alerte.created', enregistree);
    }

    return enregistree;
  }

  /**
   * Tâche 8.6 — Crée et enregistre une alerte spécifique d'écart de stock de transfert
   * (ECART_TRANSFERT_STOCK, rouge, grave) et notifie immédiatement le Superadmin.
   */
  async creerAlerteEcartTransfert(
    params: CreerAlerteEcartTransfertParams,
  ): Promise<Alerte> {
    const entiteAlerte = Alerte.creerAlerteEcartTransfert(params);
    const enregistree = await this.alerteRepository.save(entiteAlerte);

    this.logger.warn(
      `[ALERTE PRIORITAIRE SUPERADMIN] Transfert ${params.transfertId} : Écart=${params.ecartQuantite} (Exp=${params.quantiteExpediee}, Reçu=${params.quantiteRecue})`,
    );

    // Émettre les événements internes
    this.eventEmitter.emit('alerte.transfert.ecart', enregistree);
    this.eventEmitter.emit('alerte.rouge.created', enregistree);
    this.eventEmitter.emit('superadmin.notification.priority', {
      type: 'ECART_TRANSFERT_STOCK',
      alerteId: enregistree.id,
      transfertId: params.transfertId,
      ecart: params.ecartQuantite,
      description: enregistree.description,
      date: enregistree.date_notification_superadmin ?? new Date(),
    });

    return enregistree;
  }

  /**
   * Tâche 8.6 — Émet une notification prioritaire vers le Superadmin pour une alerte donnée
   * et consigne l'horodatage de notification.
   */
  async notifierSuperadminAnomalieTransfert(alerte: Alerte): Promise<Alerte> {
    alerte.emettreNotificationPrioritaireSuperadmin();
    const enregistree = await this.alerteRepository.save(alerte);

    this.logger.warn(
      `[NOTIFICATION SUPERADMIN PRIORITAIRE TRANSMISE] Alerte ${enregistree.id} | Dossier transfert ${enregistree.transfert_id ?? 'N/A'}`,
    );

    this.eventEmitter.emit('superadmin.notification.priority', {
      type: enregistree.type_anomalie,
      alerteId: enregistree.id,
      transfertId: enregistree.transfert_id,
      description: enregistree.description,
      date: enregistree.date_notification_superadmin,
    });

    return enregistree;
  }

  @OnEvent('alerte.ecart_livraison.creee')
  async handleAlerteEcartLivraison(payload: {
    id?: string;
    expedition_id: string;
    commande_id?: string;
    reference_dolibarr: string;
    bon_commande_ref?: string;
    bon_livraison_ref?: string | null;
    motif: string;
    commentaire?: string;
    quantite_reference_brouillon: number;
    quantite_constatee: number;
    ecart_absolu: number;
    ecart_signe: number;
    nature_ecart: 'manquant' | 'excedentaire' | 'conforme';
    score_risque: number;
    niveau_severite: 'CRITIQUE' | 'ELEVE' | 'MOYEN';
    details_unites?: Array<Record<string, unknown>>;
    pieces_justificatives?: Record<string, unknown>;
    declare_par?: string;
  }): Promise<Alerte> {
    const sensLabel =
      payload.nature_ecart === 'manquant'
        ? `${payload.ecart_absolu} unité(s) manquante(s)`
        : payload.nature_ecart === 'excedentaire'
          ? `${payload.ecart_absolu} unité(s) excédentaire(s)`
          : 'écart constaté';

    const description = `Écart de livraison sur la commande ${payload.reference_dolibarr} (${sensLabel} — BL/Constaté : ${payload.quantite_constatee}, Brouillon PHAOS : ${payload.quantite_reference_brouillon}, Risque : ${payload.score_risque}/100). Motif : ${payload.motif}`;

    const alerte = this.alerteRepository.create({
      type_anomalie: TypeAnomalie.ECART_LIVRAISON_COMMANDE,
      gravite: 'grave',
      couleur: 'rouge',
      statut: 'ouverte',
      description,
      ecart_quantite: payload.ecart_signe,
      notification_superadmin_envoyee: true,
      date_notification_superadmin: new Date(),
      date_detection: new Date(),
      metadata: {
        alerteSourceId: payload.id,
        expedition_id: payload.expedition_id,
        commande_id: payload.commande_id,
        reference_dolibarr: payload.reference_dolibarr,
        bon_commande_ref: payload.bon_commande_ref,
        bon_livraison_ref: payload.bon_livraison_ref ?? null,
        motif: payload.motif,
        commentaire: payload.commentaire,
        quantite_reference_brouillon: payload.quantite_reference_brouillon,
        quantite_constatee: payload.quantite_constatee,
        ecart_absolu: payload.ecart_absolu,
        ecart_signe: payload.ecart_signe,
        nature_ecart: payload.nature_ecart,
        score_risque: payload.score_risque,
        niveau_severite: payload.niveau_severite,
        details_unites: payload.details_unites ?? [],
        pieces_justificatives: payload.pieces_justificatives ?? {},
        declare_par: payload.declare_par,
      },
    });

    const enregistree = await this.alerteRepository.save(alerte);

    this.logger.warn(
      `[ALERTE ECART_LIVRAISON_COMMANDE PERSISTÉE] ID=${enregistree.id} | Commande=${payload.reference_dolibarr} | Risque=${payload.score_risque}/100`,
    );

    this.eventEmitter.emit('alerte.rouge.created', enregistree);
    this.eventEmitter.emit('superadmin.notification.priority', {
      type: TypeAnomalie.ECART_LIVRAISON_COMMANDE,
      alerteId: enregistree.id,
      commandeId: payload.commande_id,
      referenceDolibarr: payload.reference_dolibarr,
      ecart: payload.ecart_signe,
      scoreRisque: payload.score_risque,
      description: enregistree.description,
      date: enregistree.date_notification_superadmin ?? new Date(),
    });

    return enregistree;
  }

  async obtenirAlertes(filtres?: {
    statut?: StatutAlerte;
    couleur?: CouleurAlerte;
    transfertId?: string;
    typeAnomalie?: string;
  }): Promise<Alerte[]> {
    return this.alerteRepository.find({
      where: {
        ...(filtres?.statut ? { statut: filtres.statut } : {}),
        ...(filtres?.couleur ? { couleur: filtres.couleur } : {}),
        ...(filtres?.transfertId ? { transfert_id: filtres.transfertId } : {}),
        ...(filtres?.typeAnomalie ? { type_anomalie: filtres.typeAnomalie } : {}),
      },
      order: { date_detection: 'DESC' },
    });
  }

  async changerStatut(
    id: string,
    statut: StatutAlerte,
  ): Promise<Alerte> {
    const alerte = await this.alerteRepository.findOne({ where: { id } });
    if (!alerte) {
      throw new NotFoundException(`Alerte "${id}" introuvable.`);
    }

    alerte.statut = statut;
    if (statut === 'resolue') {
      alerte.date_resolution = new Date();
    }

    return this.alerteRepository.save(alerte);
  }

  /**
   * Tâche 8.7 — Marque comme traitées (résolues) les alertes d'anomalie
   * associées à un transfert suite à une régularisation par le Superadmin.
   */
  async marquerCommeTraite(
    transfertId: string,
    params?: {
      procesVerbal?: string;
      traitePar?: string;
      dateResolution?: Date;
    },
  ): Promise<Alerte[]> {
    const alertes = await this.alerteRepository.find({
      where: { transfert_id: transfertId },
    });

    const misesAJour: Alerte[] = [];
    for (const alerte of alertes) {
      alerte.marquerCommeTraite(params);
      misesAJour.push(alerte);
    }

    if (misesAJour.length > 0) {
      await this.alerteRepository.save(misesAJour);
      for (const al of misesAJour) {
        this.eventEmitter.emit('alerte.resolue', al);
        this.eventEmitter.emit('alerte.traitee', al);
      }
      this.logger.log(
        `[ARBITRAGE] ${misesAJour.length} alerte(s) marquée(s) comme traitée(s) pour le transfert ${transfertId}.`,
      );
    }

    return misesAJour;
  }

  /**
   * Tâche 8.7 — Maintient l'alerte active (`ouverte` ou `en_cours`) dans le registre
   * des contentieux lors du blocage définitif d'un transfert.
   */
  async maintenirAlerteActive(
    transfertId: string,
    params: {
      justificationBlocage: string;
      statutActif?: Extract<StatutAlerte, 'ouverte' | 'en_cours'>;
      traitePar?: string;
    },
  ): Promise<Alerte[]> {
    const alertes = await this.alerteRepository.find({
      where: { transfert_id: transfertId },
    });

    const misesAJour: Alerte[] = [];
    for (const alerte of alertes) {
      alerte.maintenirAlerteActiveEnLitige(params);
      misesAJour.push(alerte);
    }

    if (misesAJour.length > 0) {
      await this.alerteRepository.save(misesAJour);
      for (const al of misesAJour) {
        this.eventEmitter.emit('alerte.litige.bloque', al);
      }
      this.logger.warn(
        `[CONTENTIEUX ACTIF] ${misesAJour.length} alerte(s) maintenue(s) active(s) en litige pour le transfert bloqué ${transfertId}.`,
      );
    }

    return misesAJour;
  }
}
