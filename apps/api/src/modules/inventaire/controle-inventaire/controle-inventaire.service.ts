import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';

import {
  ControleInventaire,
  ScoreRisqueControle,
  StatutControleInventaire,
} from '../entities/controle-inventaire.entity';
import { Entrepot } from '../entities/entrepot.entity';
import { PiecePreuve } from '../entities/piece-preuve.entity';
import { Produit } from '../../products/entities/produit.entity';
import { AlertesService } from '../../alertes/alertes/alertes.service';
import {
  AlerteAnomalie,
  CouleurAlerte,
  GraviteAlerte,
  StatutAlerte as StatutAlerteAnomalie,
} from '../../qr/entities/alerte-anomalie.entity';

export interface ResultatEvaluationRisque {
  score_risque: ScoreRisqueControle;
  statut: StatutControleInventaire;
  distance_metres: number | null;
  preuves_completes: boolean;
  coherence_stock: boolean;
  motifs: string[];
  alerteId?: string;
}

/**
 * Calcule la distance géodésique en mètres entre deux coordonnées GPS
 * à l'aide de la formule trigonométrique de Haversine.
 * Rayon moyen de la Terre : 6 371 000 m.
 */
export function calculerDistanceHaversine(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371000; // Mètres
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const lat1Rad = lat1 * rad;
  const lat2Rad = lat2 * rad;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1Rad) *
      Math.cos(lat2Rad) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

@Injectable()
export class ControleInventaireService {
  private readonly logger = new Logger(ControleInventaireService.name);

  constructor(
    @InjectRepository(ControleInventaire)
    private readonly controleRepository: Repository<ControleInventaire>,

    @InjectRepository(Entrepot)
    private readonly entrepotRepository: Repository<Entrepot>,

    @InjectRepository(PiecePreuve)
    private readonly piecePreuveRepository: Repository<PiecePreuve>,

    @InjectRepository(Produit)
    private readonly produitRepository: Repository<Produit>,

    @InjectRepository(AlerteAnomalie)
    private readonly alerteAnomalieRepository: Repository<AlerteAnomalie>,

    private readonly alertesService: AlertesService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private async chargerControleComplet(
    id: string,
  ): Promise<ControleInventaire | null> {
    return this.controleRepository.findOne({
      where: { id },
      relations: {
        entrepot: true,
        piecesPreuve: true,
        produits: {
          codeQr: true,
        },
      },
    });
  }

  /**
   * Tâche 5.4 — Algorithme d'évaluation automatique de conformité et calcul du score de risque :
   *
   * 1. Distance géodésique (Haversine) entre position GPS déclarée et localisation théorique de l'entrepôt
   * 2. Analyse des critères :
   *    - Distance <= 200m et preuves complètes -> Vert (Conforme)
   *    - Distance entre 200m et 1000m ou justificatif incomplet -> Orange (Risque mineur)
   *    - Distance > 1000m, absence de preuves probantes ou incohérence de stock -> Rouge (Risque majeur)
   * 3. Mise à jour de `score_risque` et `statut` (conforme ou anomalie)
   * 4. Création automatique d'une AlerteAnomalie si classé Orange ou Rouge
   */
  async calculerScoreRisque(
    inventaireOuId: ControleInventaire | string,
  ): Promise<ResultatEvaluationRisque> {
    const debut = Date.now();

    // 1. Chargement complet du contrôle d'inventaire
    let controle: ControleInventaire | null = null;
    if (typeof inventaireOuId === 'string') {
      controle = await this.chargerControleComplet(inventaireOuId);
    } else {
      controle = inventaireOuId;
      if (!controle.entrepot || !controle.piecesPreuve) {
        controle = await this.chargerControleComplet(controle.id);
      }
    }

    if (!controle) {
      throw new NotFoundException('Contrôle d’inventaire introuvable.');
    }

    const entrepot = controle.entrepot;
    const motifs: string[] = [];
    let distanceMetres: number | null = null;

    // 2. Vérification spatiale (coordonnées GPS de l'inventaire et de l'entrepôt)
    const coordonneesInventaireValides =
      typeof controle.latitude === 'number' &&
      typeof controle.longitude === 'number' &&
      !Number.isNaN(controle.latitude) &&
      !Number.isNaN(controle.longitude);

    const coordonneesEntrepotValides =
      entrepot &&
      typeof entrepot.latitude === 'number' &&
      typeof entrepot.longitude === 'number' &&
      !Number.isNaN(entrepot.latitude) &&
      !Number.isNaN(entrepot.longitude);

    if (coordonneesInventaireValides && coordonneesEntrepotValides) {
      distanceMetres = calculerDistanceHaversine(
        controle.latitude!,
        controle.longitude!,
        entrepot.latitude,
        entrepot.longitude,
      );
    } else {
      motifs.push(
        'Absence de coordonnées GPS exploitables sur le contrôle ou l’entrepôt récepteur.',
      );
    }

    // 3. Vérification de l'exhaustivité des pièces justificatives (au moins 1 cliché valide)
    const nbPhotos = controle.piecesPreuve?.length ?? 0;
    const preuvesCompletes = nbPhotos >= 1;
    if (!preuvesCompletes) {
      motifs.push('Absence de pièces justificatives photographiques probantes.');
    }

    // 4. Vérification de la cohérence de stock et des codes QR associés
    let coherenceStock = true;
    if (controle.produits && controle.produits.length > 0) {
      for (const produit of controle.produits) {
        if (produit.codeQr?.statut === 'bloque') {
          coherenceStock = false;
          motifs.push(
            `Incohérence de stock : le produit ${produit.numero_serie} est associé à un QR code bloqué.`,
          );
        }
      }
    }

    // 5. Application des règles de classification (Vert / Orange / Rouge)
    let scoreRisque: ScoreRisqueControle;
    let statutControle: StatutControleInventaire;

    if (
      distanceMetres === null ||
      distanceMetres > 1000 ||
      !coherenceStock
    ) {
      // RISQUE MAJEUR : Rouge
      scoreRisque = ScoreRisqueControle.ROUGE;
      statutControle = StatutControleInventaire.ANOMALIE;
      if (distanceMetres !== null && distanceMetres > 1000) {
        motifs.push(
          `Écart géographique critique : ${distanceMetres}m (seuil toléré <= 200m, alerte rouge > 1000m).`,
        );
      }
    } else if (distanceMetres > 200 || !preuvesCompletes) {
      // RISQUE MINEUR : Orange
      scoreRisque = ScoreRisqueControle.ORANGE;
      statutControle = StatutControleInventaire.ANOMALIE;
      if (distanceMetres > 200) {
        motifs.push(
          `Écart géographique modéré : ${distanceMetres}m (seuil conforme <= 200m).`,
        );
      }
    } else {
      // CONFORME : Vert
      scoreRisque = ScoreRisqueControle.VERT;
      statutControle = StatutControleInventaire.CONFORME;
      motifs.push(
        `Inventaire conforme sur site (${distanceMetres}m <= 200m) avec justificatifs complets (${nbPhotos} photo(s)).`,
      );
    }

    // 6. Mise à jour et persistance du statut et du score sur le contrôle
    controle.score_risque = scoreRisque;
    controle.statut = statutControle;
    await this.controleRepository.save(controle);

    // 7. Déclenchement automatique de l'alerte pour les scores Orange et Rouge
    let alerteId: string | undefined;

    if (
      scoreRisque === ScoreRisqueControle.ORANGE ||
      scoreRisque === ScoreRisqueControle.ROUGE
    ) {
      const estRouge = scoreRisque === ScoreRisqueControle.ROUGE;
      const typeAnomalie = estRouge
        ? 'ECART_GEOGRAPHIQUE_CRITIQUE'
        : 'ECART_GEOGRAPHIQUE_MINEUR';
      const gravite = estRouge ? 'grave' : 'moyenne';
      const couleur = estRouge ? 'rouge' : 'orange';

      const description = `[Contrôle ${controle.id}] Réception à l'entrepôt "${entrepot?.nom || 'Inconnu'}" : ${motifs.join(' | ')}`;

      const metadata: Record<string, unknown> = {
        controle_inventaire_id: controle.id,
        entrepot_id: entrepot?.id,
        entrepot_nom: entrepot?.nom,
        distance_metres: distanceMetres,
        nombre_photos: nbPhotos,
        latitude_declaree: controle.latitude,
        longitude_declaree: controle.longitude,
        latitude_entrepot: entrepot?.latitude,
        longitude_entrepot: entrepot?.longitude,
        motifs,
      };

      // Création de l'Alerte via AlertesService (table `alertes`)
      const nouvelleAlerte = await this.alertesService.creerAlerte({
        type_anomalie: typeAnomalie,
        gravite,
        couleur,
        description,
        controle_inventaire_id: controle.id,
        metadata,
      });

      alerteId = nouvelleAlerte.id;

      // Création miroir dans la table `alertes_anomalies`
      try {
        const anomalie = this.alerteAnomalieRepository.create({
          type_anomalie: typeAnomalie,
          gravite: estRouge ? GraviteAlerte.GRAVE : GraviteAlerte.MOYENNE,
          couleur: estRouge ? CouleurAlerte.ROUGE : CouleurAlerte.ORANGE,
          statut: StatutAlerteAnomalie.OUVERTE,
          description,
          metadata,
        });
        await this.alerteAnomalieRepository.save(anomalie);
      } catch (err) {
        this.logger.warn(`Enregistrement anomalie miroir ignoré : ${err}`);
      }

      this.logger.warn(
        `Alerte générée (${couleur.toUpperCase()}) pour inventaire "${controle.id}" : ${motifs.join(', ')}`,
      );
    }

    const dureeMs = Date.now() - debut;
    this.logger.log(
      `Évaluation scoring inventaire "${controle.id}" terminée en ${dureeMs}ms -> Score: ${scoreRisque.toUpperCase()} | Statut: ${statutControle}`,
    );

    // 8. Émission de l'événement d'évaluation terminée
    this.eventEmitter.emit('inventory.control.evaluated', {
      controleId: controle.id,
      score_risque: scoreRisque,
      statut: statutControle,
      distance_metres: distanceMetres,
      alerteId,
      motifs,
    });

    return {
      score_risque: scoreRisque,
      statut: statutControle,
      distance_metres: distanceMetres,
      preuves_completes: preuvesCompletes,
      coherence_stock: coherenceStock,
      motifs,
      alerteId,
    };
  }

  /**
   * Évalue le risque et retourne l'entité ControleInventaire mise à jour avec ses relations.
   */
  async evaluerEtMettreAJourControle(
    id: string,
  ): Promise<ControleInventaire> {
    await this.calculerScoreRisque(id);
    const controle = await this.controleRepository.findOne({
      where: { id },
      relations: {
        entrepot: true,
        piecesPreuve: true,
        produits: true,
      },
    });
    if (!controle) {
      throw new NotFoundException(`Contrôle d’inventaire "${id}" introuvable.`);
    }
    return controle;
  }

  /**
   * Écouteur réactif automatique sur la soumission d'une réception d'inventaire
   */
  @OnEvent('inventory.reception.submitted', { async: true })
  async handleReceptionSubmitted(payload: {
    controleId: string;
    controle?: ControleInventaire;
  }): Promise<void> {
    try {
      await this.calculerScoreRisque(payload.controle || payload.controleId);
    } catch (err: any) {
      this.logger.error(
        `Erreur lors du calcul automatique du score de risque : ${err?.message}`,
        err?.stack,
      );
    }
  }
}