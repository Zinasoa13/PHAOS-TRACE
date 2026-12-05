import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Produit } from './entities/produit.entity';
import { LotImport } from '../imports/entities/lot-import.entity';
import { CodeQR } from '../qr/entities/code-qr.entity';
import {
  ControleInventaire,
  ScoreRisqueControle,
  StatutControleInventaire,
} from '../inventaire/entities/controle-inventaire.entity';
import { PiecePreuve } from '../inventaire/entities/piece-preuve.entity';
import { User } from '../identity/users/entities/user.entity';
import { verifierAccesProduit } from './product-access';

export type NatureEvenementProduit =
  | 'creation_produit'
  | 'importation'
  | 'generation_qr'
  | 'activation_qr'
  | 'controle_inventaire'
  | 'anomalie_inventaire'
  | 'resolution_anomalie'
  | 'transfert'
  | 'distribution';

export interface ProductHistoryProof {
  id: string;
  url_fichier: string;
  type_mime: string;
  date_capture: Date;
  type_source: string;
}

export interface ProductHistoryEvent {
  id: string;
  horodatage: Date;
  nature_evenement: NatureEvenementProduit;
  libelle: string;
  acteur_responsable: string | null;
  localisation: string | null;
  statut_resultant: string | null;
  description?: string;
  preuves: ProductHistoryProof[];
}

@Injectable()
export class ProductHistoryService {
  constructor(
    @InjectRepository(Produit)
    private readonly produitRepository: Repository<Produit>,
    @InjectRepository(LotImport)
    private readonly lotImportRepository: Repository<LotImport>,
    @InjectRepository(CodeQR)
    private readonly codeQrRepository: Repository<CodeQR>,
    @InjectRepository(ControleInventaire)
    private readonly controleRepository: Repository<ControleInventaire>,
    @InjectRepository(PiecePreuve)
    private readonly piecePreuveRepository: Repository<PiecePreuve>,
  ) {}

  async obtenirHistorique(produitId: string, user: User): Promise<ProductHistoryEvent[]> {
    const produit = await this.produitRepository.findOne({
      where: { id: produitId },
      relations: { lotProduit: true },
    });
    if (!produit) throw new NotFoundException('Produit non trouvé');
    verifierAccesProduit(user, produit.lotProduit?.id_entreprise_ref, {
      autoriserProduitNonRattache: true,
    });

    const evenements: ProductHistoryEvent[] = [
      {
        id: `produit:${produit.id}`,
        horodatage: produit.date_creation,
        nature_evenement: 'creation_produit',
        libelle: 'Création du produit',
        acteur_responsable: null,
        localisation: null,
        statut_resultant: produit.statut_stock,
        description: `Produit ${produit.numero_serie} créé dans PHAOS TRACE.`,
        preuves: [],
      },
    ];

    const lotImport = produit.lot_import_id
      ? await this.lotImportRepository.findOne({
          where: { id: produit.lot_import_id },
        })
      : null;
    if (lotImport) {
      evenements.push({
        id: `import:${lotImport.id}`,
        horodatage: lotImport.date_creation,
        nature_evenement: 'importation',
        libelle: 'Importation du produit',
        acteur_responsable: null,
        localisation: null,
        statut_resultant: lotImport.statut,
        description: `Importé depuis « ${lotImport.nom_fichier} ».`,
        preuves: [],
      });
    }

    const [codesQr, controles] = await Promise.all([
      this.codeQrRepository.find({
        where: { produit_id: produit.id },
        order: { date_generation: 'ASC' },
      }),
      this.controleRepository
        .createQueryBuilder('controle')
        .innerJoin('controle.produits', 'produit', 'produit.id = :produitId', {
          produitId: produit.id,
        })
        .distinct(true)
        .orderBy('controle.date_creation', 'ASC')
        .getMany(),
    ]);

    for (const qr of codesQr) {
      const preuveQr: ProductHistoryProof[] = qr.url_image
        ? [
            {
              id: `qr-image:${qr.id}`,
              url_fichier: qr.url_image,
              type_mime: 'image/png',
              date_capture: qr.date_generation,
              type_source: 'qrcode',
            },
          ]
        : [];
      evenements.push({
        id: `qr-generation:${qr.id}`,
        horodatage: qr.date_generation,
        nature_evenement: 'generation_qr',
        libelle: 'Génération du QR code',
        acteur_responsable: null,
        localisation: null,
        statut_resultant: 'généré',
        description: `QR code ${qr.code} généré pour le produit.`,
        preuves: preuveQr,
      });

      if (qr.date_activation) {
        evenements.push({
          id: `qr-activation:${qr.id}`,
          horodatage: qr.date_activation,
          nature_evenement: 'activation_qr',
          libelle: 'Activation du QR code',
          acteur_responsable: null,
          localisation: null,
          statut_resultant: qr.statut,
          description: `QR code ${qr.code} activé.`,
          preuves: preuveQr,
        });
      }
    }

    const pieces = controles.length
      ? await this.piecePreuveRepository.find({
          where: { controle_inventaire_id: In(controles.map((controle) => controle.id)) },
          order: { date_capture: 'ASC' },
        })
      : [];
    const preuvesParControle = new Map<string, ProductHistoryProof[]>();
    for (const piece of pieces) {
      if (!piece.controle_inventaire_id) continue;
      const preuves = preuvesParControle.get(piece.controle_inventaire_id) ?? [];
      preuves.push(this.normaliserPreuve(piece));
      preuvesParControle.set(piece.controle_inventaire_id, preuves);
    }

    for (const controle of controles) {
      const preuves = preuvesParControle.get(controle.id) ?? [];
      const localisation =
        controle.latitude !== null &&
        controle.latitude !== undefined &&
        controle.longitude !== null &&
        controle.longitude !== undefined
          ? `${controle.lieu_entrepot} (${controle.latitude}, ${controle.longitude})`
          : controle.lieu_entrepot || null;
      const anomalie =
        controle.statut === StatutControleInventaire.ANOMALIE ||
        controle.statut === StatutControleInventaire.RESOLU ||
        controle.score_risque === ScoreRisqueControle.ORANGE ||
        controle.score_risque === ScoreRisqueControle.ROUGE;

      evenements.push({
        id: `controle:${controle.id}`,
        horodatage: controle.date_creation,
        nature_evenement: anomalie ? 'anomalie_inventaire' : 'controle_inventaire',
        libelle: anomalie ? 'Anomalie de contrôle d’inventaire' : 'Contrôle d’inventaire',
        acteur_responsable: controle.nom_responsable || null,
        localisation,
        statut_resultant: anomalie ? 'anomalie' : controle.statut,
        description: `${controle.type_controle} — risque ${controle.score_risque}.`,
        preuves,
      });

      if (controle.date_resolution) {
        evenements.push({
          id: `resolution:${controle.id}`,
          horodatage: controle.date_resolution,
          nature_evenement: 'resolution_anomalie',
          libelle: 'Résolution de l’anomalie',
          acteur_responsable: controle.resolu_par || null,
          localisation,
          statut_resultant: controle.decision_resolution || controle.statut,
          description: controle.commentaire_resolution || controle.decision_resolution || undefined,
          preuves,
        });
      }
    }

    return evenements.sort(
      (a, b) => a.horodatage.getTime() - b.horodatage.getTime(),
    );
  }

  private normaliserPreuve(piece: PiecePreuve): ProductHistoryProof {
    return {
      id: piece.id,
      url_fichier: piece.url_fichier,
      type_mime: piece.type_mime,
      date_capture: piece.date_capture,
      type_source: piece.type_source || piece.source_type || 'inventaire',
    };
  }
}
