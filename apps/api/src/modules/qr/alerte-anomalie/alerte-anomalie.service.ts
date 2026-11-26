import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  AlerteAnomalie,
  GraviteAlerte,
  CouleurAlerte,
  StatutAlerte,
  TypeAnomalie,
} from '../entities/alerte-anomalie.entity';
import { AuditService } from '../../audit/audit.service';
import { QrAlertsGateway } from '../qr-alerts.gateway';

export interface DeclencherAlerteParams {
  type_anomalie?: string;
  description: string;
  code_qr_id?: string;
  numero_serie?: string;
  produit_id?: string;
  metadata?: Record<string, any>;
  userId?: string;
}

/**
 * Service de gestion des alertes et anomalies critiques (Tâche 4.2).
 */
@Injectable()
export class AlerteAnomalieService {
  private readonly logger = new Logger(AlerteAnomalieService.name);

  constructor(
    @InjectRepository(AlerteAnomalie)
    private readonly alerteRepository: Repository<AlerteAnomalie>,
    private readonly auditService: AuditService,
    private readonly qrAlertsGateway: QrAlertsGateway,
  ) {}

  /**
   * Déclenche une alerte anomalie rouge de gravité maximale (GRAVE) suite à un incident
   * (ex: DOUBLON_QR détecté ou tentative d'activation frauduleuse/collision).
   *
   * 1. Insère l'enregistrement dans la table `alertes_anomalies`.
   * 2. Journalise l'incident de sécurité dans les logs d'audit avec les métadonnées produit.
   * 3. Émet un événement WebSocket temps réel vers l'interface Superadmin.
   */
  async declencherAlerte(params: DeclencherAlerteParams): Promise<AlerteAnomalie> {
    const typeAnomalie = params.type_anomalie || TypeAnomalie.DOUBLON_QR;

    // 1. Insertion de l'alerte anomalie rouge
    const alerte = this.alerteRepository.create({
      type_anomalie: typeAnomalie,
      gravite: GraviteAlerte.GRAVE,
      couleur: CouleurAlerte.ROUGE,
      statut: StatutAlerte.OUVERTE,
      description: params.description,
      code_qr_id: params.code_qr_id,
      numero_serie: params.numero_serie,
      produit_id: params.produit_id,
      metadata: params.metadata,
      date_detection: new Date(),
    });

    const alerteSauvegardee = await this.alerteRepository.save(alerte);
    this.logger.warn(
      `[AlerteAnomalie] Alerte rouge créée : id=${alerteSauvegardee.id}, type=${typeAnomalie}, n° série=${params.numero_serie}`,
    );

    // 2. Journalisation de l'incident de sécurité dans les logs d'audit
    try {
      await this.auditService.log({
        userId: params.userId,
        action: 'DOUBLON_QR_BLOQUE',
        entity: 'CodeQR',
        entityId: params.code_qr_id,
        details: {
          alerte_id: alerteSauvegardee.id,
          type_anomalie: typeAnomalie,
          gravite: GraviteAlerte.GRAVE,
          couleur: CouleurAlerte.ROUGE,
          numero_serie: params.numero_serie,
          produit_id: params.produit_id,
          motif: params.description,
          metadata: params.metadata,
        },
      });
    } catch (auditErr) {
      this.logger.error(`Erreur lors de la journalisation d'audit: ${auditErr}`);
    }

    // 3. Émission de l'alerte temps réel via WebSocket vers le Superadmin
    try {
      this.qrAlertsGateway.emettreAlerte(alerteSauvegardee);
    } catch (wsErr) {
      this.logger.error(`Erreur émission WebSocket alerte: ${wsErr}`);
    }

    return alerteSauvegardee;
  }

  /**
   * Récupère la liste des alertes (avec filtres optionnels par statut ou couleur).
   */
  async obtenirAlertes(filtres?: {
    statut?: StatutAlerte;
    couleur?: CouleurAlerte;
    limite?: number;
  }): Promise<AlerteAnomalie[]> {
    const qb = this.alerteRepository
      .createQueryBuilder('alerte')
      .orderBy('alerte.date_detection', 'DESC')
      .take(filtres?.limite || 100);

    if (filtres?.statut) {
      qb.andWhere('alerte.statut = :statut', { statut: filtres.statut });
    }

    if (filtres?.couleur) {
      qb.andWhere('alerte.couleur = :couleur', { couleur: filtres.couleur });
    }

    return qb.getMany();
  }

  /**
   * Récupère une alerte par son identifiant UUID.
   */
  async obtenirAlerteParId(id: string): Promise<AlerteAnomalie> {
    const alerte = await this.alerteRepository.findOne({ where: { id } });
    if (!alerte) {
      throw new NotFoundException(`Alerte avec l'identifiant "${id}" introuvable.`);
    }
    return alerte;
  }

  /**
   * Met à jour le statut d'une alerte (ex: 'en_cours', 'resolue').
   */
  async changerStatut(id: string, statut: StatutAlerte): Promise<AlerteAnomalie> {
    const alerte = await this.obtenirAlerteParId(id);
    alerte.statut = statut;
    if (statut === StatutAlerte.RESOLUE) {
      alerte.date_resolution = new Date();
    }

    const alerteMiseAJour = await this.alerteRepository.save(alerte);
    this.qrAlertsGateway.emettreAlerteMiseAJour(alerteMiseAJour);
    return alerteMiseAJour;
  }

  /**
   * Tâche 4.3 — Met à jour l'anomalie liée à un produit dont le QR code est régénéré.
   * Bascule le statut à 'en_cours' et consigne les détails de la régénération dans les métadonnées.
   */
  async marquerRegenerationEnCours(
    produitId: string,
    details: {
      ancienCodeQrId?: string;
      nouveauCodeQrId: string;
      nouveauCode: string;
      dateRegeneration: Date;
    },
  ): Promise<AlerteAnomalie | null> {
    const alerte = await this.alerteRepository.findOne({
      where: [
        { produit_id: produitId, statut: StatutAlerte.OUVERTE },
        { produit_id: produitId, statut: StatutAlerte.EN_COURS },
      ],
      order: { date_detection: 'DESC' },
    });

    if (!alerte) {
      return null;
    }

    alerte.statut = StatutAlerte.EN_COURS;
    alerte.metadata = {
      ...(alerte.metadata || {}),
      regeneration: {
        ancien_code_qr_id: details.ancienCodeQrId,
        nouveau_code_qr_id: details.nouveauCodeQrId,
        nouveau_code: details.nouveauCode,
        date_regeneration: details.dateRegeneration.toISOString(),
      },
    };
    alerte.description = `${alerte.description} [Régénération en cours : nouveau QR ${details.nouveauCode}]`;

    const alerteMiseAJour = await this.alerteRepository.save(alerte);
    this.qrAlertsGateway.emettreAlerteMiseAJour(alerteMiseAJour);
    this.logger.log(
      `[AlerteAnomalie] Anomalie ${alerte.id} mise à jour en 'en_cours' suite à la régénération du produit ${produitId}`,
    );

    return alerteMiseAJour;
  }

  /**
   * Tâche 4.4 — Journalise l'audit lors de l'activation en masse de QR codes.
   */
  async enregistrerAudit(params: {
    nombreActives: number;
    userId?: string;
    details?: Record<string, any>;
  }): Promise<void> {
    try {
      await this.auditService.log({
        userId: params.userId,
        action: 'ACTIVATION_MASSE_QR',
        entity: 'CodeQR',
        details: {
          nombreActives: params.nombreActives,
          date_activation: new Date().toISOString(),
          ...(params.details || {}),
        },
      });
    } catch (err) {
      this.logger.error(
        `Erreur lors de l'enregistrement de l'audit d'activation en masse: ${err}`,
      );
    }
  }
}
