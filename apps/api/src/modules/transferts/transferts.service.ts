import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';

import { Transfert } from './entities/transfert.entity';
import {
  StatutTransfert,
  estTransitionTransfertAutorisee,
} from './enums/statut-transfert.enum';
import { Produit, StatutStock } from '../products/entities/produit.entity';
import { Entrepot } from '../entrepots/entities/entrepot.entity';
import { Alerte } from '../alertes/entities/alerte.entity';
import { AlertesService } from '../alertes/alertes/alertes.service';
import { RiskService } from '../risk/risk/risk.service';
import { ShipTransferDto } from './dto/ship-transfer.dto';
import { ReceiveTransferDto } from './dto/receive-transfer.dto';
import { DeclareTransferAnomalyDto } from './dto/declare-transfer-anomaly.dto';
import {
  BlockTransferDto,
  ResolveTransferDto,
} from './dto/arbitrate-transfer.dto';

export interface AssocierProduitsTransfertInput {
  transfertId: string;
  produitIds: string[];
  latitudeExpedition?: number;
  longitudeExpedition?: number;
  dateExpedition?: Date;
}

export interface ChangerStatutTransfertInput {
  transfertId: string;
  prochainStatut: StatutTransfert;
  quantiteRecue?: number;
  quantiteBrouillonDeduction?: number;
  latitudeReception?: number;
  longitudeReception?: number;
  dateReception?: Date;
}

/** Résultat d'une déclaration de départ de transfert. */
export interface ResultatExpedition {
  transfert: Transfert;
  nombreProduits: number;
  unites_en_transit: number;
}

/** Résultat d'une déclaration de réception en brouillon. */
export interface ResultatReceptionBrouillon {
  transfert: Transfert;
  quantite_recue: number;
  quantite_brouillon_deduction: number;
  nombreProduitsScannees: number;
}

/** Résultat de l'analyse d'écart de quantité sur un transfert (Tâche 8.6). */
export interface DetectionEcartTransfertResultat {
  ecart: number;
  delta: number;
  sens: 'manquant' | 'excedentaire' | 'conforme';
  manquant: number;
  excedentaire: number;
  quantiteExpediee: number;
  quantiteRecue: number;
}

@Injectable()
export class TransfertsService {
  private readonly logger = new Logger(TransfertsService.name);
  private readonly storageDir: string;

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Transfert)
    private readonly transfertRepository: Repository<Transfert>,
    @InjectRepository(Produit)
    private readonly produitRepository: Repository<Produit>,
    @InjectRepository(Entrepot)
    private readonly entrepotRepository: Repository<Entrepot>,
    @InjectRepository(Alerte)
    private readonly alerteRepository: Repository<Alerte>,
    private readonly riskService: RiskService,
    private readonly alertesService: AlertesService,
  ) {
    const configuredPath =
      process.env.TRANSFERT_STORAGE_PATH || 'uploads/transferts';
    this.storageDir = path.resolve(process.cwd(), configuredPath);
  }

  /**
   * Tâche 8.6 — Moteur de détection des écarts de quantité sur un transfert.
   * Analyse la différence entre quantite_recue et quantite_expediee,
   * calcule le volume absolu (delta) et qualifie le sens (manquant vs excédentaire).
   */
  detecterEcartTransfert(transfert: Transfert): DetectionEcartTransfertResultat {
    const quantiteExpediee = Number(transfert.quantite_expediee ?? 0);
    const quantiteRecue = Number(transfert.quantite_recue ?? 0);
    const ecart = quantiteRecue - quantiteExpediee;
    const delta = Math.abs(ecart);

    let sens: 'manquant' | 'excedentaire' | 'conforme' = 'conforme';
    let manquant = 0;
    let excedentaire = 0;

    if (ecart < 0) {
      sens = 'manquant';
      manquant = delta;
    } else if (ecart > 0) {
      sens = 'excedentaire';
      excedentaire = delta;
    }

    return {
      ecart,
      delta,
      sens,
      manquant,
      excedentaire,
      quantiteExpediee,
      quantiteRecue,
    };
  }

  /**
   * Persiste un fichier binaire (Buffer Multer) dans le répertoire de stockage
   * des preuves de transfert et retourne l'URL relative de téléchargement.
   */
  private async persisterFichier(
    buffer: Buffer,
    mimetype: string,
  ): Promise<string> {
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
    const extension = mimetype.includes('jpeg') ? 'jpg' : 'png';
    const nomFichier = `${Date.now()}-${randomUUID()}.${extension}`;
    const cheminPhysique = path.join(this.storageDir, nomFichier);
    fs.writeFileSync(cheminPhysique, buffer);
    return `/uploads/transferts/${nomFichier}`;
  }

  /**
   * Tâche 8.2 — Déclaration de départ de transfert avec photos du chargement
   * et localisation GPS.
   *
   * Flux atomique :
   * 1. Valider les entrepôts (source ≠ destination et les deux existent).
   * 2. Résoudre les produits (par produit_ids OU reference_lot).
   * 3. Vérifier l'éligibilité : aucun QR code bloqué parmi les produits.
   * 4. Dans une transaction TypeORM :
   *    a. Persister les photos (chargement + bon d'enlèvement).
   *    b. Créer le Transfert au statut EN_TRANSIT.
   *    c. Mettre à jour chaque Produit : statut_stock → EN_TRANSIT,
   *       unites_en_transit += unites_du_produit.
   * 5. Retourner le transfert créé avec le nombre de produits et d'unités.
   */
  async expedierTransfert(
    dto: ShipTransferDto,
    fichiers: Express.Multer.File[],
  ): Promise<ResultatExpedition> {
    // ── 1. Validation des entrepôts ──────────────────────────────────────────
    const [source, destination] = await Promise.all([
      this.entrepotRepository.findOne({
        where: { id: dto.entrepot_source_id },
      }),
      this.entrepotRepository.findOne({
        where: { id: dto.entrepot_destination_id },
      }),
    ]);

    if (!source) {
      throw new NotFoundException(
        `Entrepôt source introuvable : ${dto.entrepot_source_id}`,
      );
    }
    if (!destination) {
      throw new NotFoundException(
        `Entrepôt destination introuvable : ${dto.entrepot_destination_id}`,
      );
    }
    if (source.id === destination.id) {
      throw new BadRequestException(
        "L'entrepôt source et l'entrepôt destination doivent être différents.",
      );
    }

    // ── 2. Résolution des produits ───────────────────────────────────────────
    let produits: Produit[] = [];

    if (dto.produit_ids && dto.produit_ids.length > 0) {
      const uniqueIds = Array.from(new Set(dto.produit_ids));
      produits = await this.produitRepository.find({
        where: { id: In(uniqueIds) },
        relations: { codeQr: true },
      });
      if (produits.length !== uniqueIds.length) {
        throw new NotFoundException(
          'Un ou plusieurs produits spécifiés sont introuvables.',
        );
      }
    } else if (dto.reference_lot) {
      produits = await this.produitRepository.find({
        where: { reference_lot: dto.reference_lot },
        relations: { codeQr: true },
      });
      if (produits.length === 0) {
        throw new NotFoundException(
          `Aucun produit trouvé pour le lot : ${dto.reference_lot}`,
        );
      }
    } else {
      throw new BadRequestException(
        'Veuillez fournir au moins un produit_ids ou une reference_lot.',
      );
    }

    // ── 3. Vérification de l'éligibilité (aucun QR bloqué) ──────────────────
    const produitsBlockes = produits.filter(
      (p) => p.codeQr?.statut === 'bloque',
    );
    if (produitsBlockes.length > 0) {
      const serials = produitsBlockes.map((p) => p.numero_serie).join(', ');
      throw new BadRequestException(
        `Les produits suivants ont un QR code bloqué et ne peuvent pas être expédiés : ${serials}`,
      );
    }

    // ── 4a. Persister les photos (hors transaction pour libérer l'I/O tôt) ──
    const photosChargementUrls: string[] = [];
    let photoBonEnlevementUrl: string | undefined;

    // Séparer les fichiers multipart selon leur champ
    const fichiersChargement = fichiers.filter(
      (f) => f.fieldname === 'photos_chargement',
    );
    const fichierBon = fichiers.find(
      (f) => f.fieldname === 'photo_bon_enlevement',
    );

    if (fichiersChargement.length === 0) {
      throw new BadRequestException(
        'Au moins une photo du chargement est obligatoire.',
      );
    }

    for (const fichier of fichiersChargement) {
      const url = await this.persisterFichier(fichier.buffer, fichier.mimetype);
      photosChargementUrls.push(url);
    }

    if (fichierBon) {
      photoBonEnlevementUrl = await this.persisterFichier(
        fichierBon.buffer,
        fichierBon.mimetype,
      );
    }

    // ── 4b. Transaction atomique ─────────────────────────────────────────────
    return this.dataSource.transaction(async (manager) => {
      const transfertRepo = manager.getRepository(Transfert);
      const produitRepo = manager.getRepository(Produit);

      // Créer le transfert
      const transfert = transfertRepo.create({
        entrepot_source_id: dto.entrepot_source_id,
        entrepotSource: source,
        entrepot_destination_id: dto.entrepot_destination_id,
        entrepotDestination: destination,
        statut: StatutTransfert.EN_TRANSIT,
        produits,
        quantite_expediee: produits.reduce(
          (acc, p) => acc + Math.max(1, p.unites ?? 1),
          0,
        ),
        latitude_expedition: dto.latitude_expedition,
        longitude_expedition: dto.longitude_expedition,
        date_expedition: dto.date_expedition
          ? new Date(dto.date_expedition)
          : new Date(),
        photos_chargement: photosChargementUrls,
        photo_bon_enlevement: photoBonEnlevementUrl,
      });

      const transfertSauvegarde = await transfertRepo.save(transfert);

      // Mise à jour des produits
      let totalUnites = 0;
      for (const produit of produits) {
        const unites = Math.max(1, produit.unites ?? 1);
        produit.unites_en_transit = (produit.unites_en_transit ?? 0) + unites;
        produit.statut_stock = StatutStock.EN_TRANSIT;
        totalUnites += unites;
      }
      await produitRepo.save(produits);

      this.logger.log(
        `Transfert ${transfertSauvegarde.id} créé : ${produits.length} produit(s), ${totalUnites} unité(s) en transit.`,
      );

      return {
        transfert: transfertSauvegarde,
        nombreProduits: produits.length,
        unites_en_transit: totalUnites,
      };
    });
  }

  /**
   * Tâche 8.3 — Déclaration de réception de transfert en mode brouillon.
   *
   * Flux atomique :
   * 1. Vérifier que le transfert existe et est au statut EN_TRANSIT.
   * 2. Résoudre optionnellement les produits scannés (par UUID ou codes QR).
   * 3. Persister les photos de déchargement sur disque.
   * 4. Dans une transaction TypeORM :
   *    a. Appeler enregistrerReceptionBrouillon() sur l'entité (machine à états).
   *    b. Sauvegarder le transfert (statut → RECEPTION_BROUILLON).
   *    c. NE PAS modifier le stock de l'entrepôt (différé à la validation).
   * 5. Retourner le transfert mis à jour.
   */
  async recevoirTransfert(
    dto: ReceiveTransferDto,
    fichiers: Express.Multer.File[],
  ): Promise<ResultatReceptionBrouillon> {
    // ── 1. Charger le transfert avec ses produits ────────────────────────────
    const transfert = await this.transfertRepository.findOne({
      where: { id: dto.transfert_id },
      relations: { produits: true, entrepotSource: true, entrepotDestination: true },
    });

    if (!transfert) {
      throw new NotFoundException(
        `Transfert introuvable : ${dto.transfert_id}`,
      );
    }

    if (transfert.statut !== StatutTransfert.EN_TRANSIT) {
      throw new BadRequestException(
        `Ce transfert ne peut pas être réceptionné : statut actuel « ${transfert.statut} » (attendu : en_transit).`,
      );
    }

    // ── 2. Résolution optionnelle des produits scannés ───────────────────────
    let produitsScannees: Produit[] = [];
    let produitsRecusIds: string[] = [];

    if (dto.produit_ids && dto.produit_ids.length > 0) {
      const uniqueIds = Array.from(new Set(dto.produit_ids));
      produitsScannees = await this.produitRepository.find({
        where: { id: In(uniqueIds) },
      });
      produitsRecusIds = produitsScannees.map((p) => p.id);
    } else if (dto.codes_qr_scannes && dto.codes_qr_scannes.length > 0) {
      // Résolution par numéro de série (= donnée encodée dans le QR code)
      produitsScannees = await this.produitRepository.find({
        where: dto.codes_qr_scannes.map((ns) => ({ numero_serie: ns })),
      });
      produitsRecusIds = produitsScannees.map((p) => p.id);
    }

    // ── 3. Persister les photos de déchargement ──────────────────────────────
    const photosDechargementUrls: string[] = [];
    const fichiersDecharge = fichiers.filter(
      (f) => f.fieldname === 'photos_dechargement',
    );

    if (fichiersDecharge.length === 0) {
      throw new BadRequestException(
        'Au moins une photo de déchargement est obligatoire pour déclarer la réception.',
      );
    }

    for (const fichier of fichiersDecharge) {
      const url = await this.persisterFichier(fichier.buffer, fichier.mimetype);
      photosDechargementUrls.push(url);
    }

    // ── 4. Transaction atomique (brouillon — stock non modifié) ──────────────
    return this.dataSource.transaction(async (manager) => {
      const transfertRepo = manager.getRepository(Transfert);

      // Recharger l'entité dans la transaction pour le verrou
      const transfertTx = await transfertRepo.findOne({
        where: { id: dto.transfert_id },
        relations: { produits: true },
        lock: { mode: 'pessimistic_write' },
      });

      if (!transfertTx) {
        throw new NotFoundException(`Transfert introuvable : ${dto.transfert_id}`);
      }

      // Machine à états : INITIE/EN_TRANSIT → RECEPTION_BROUILLON
      transfertTx.enregistrerReceptionBrouillon({
        quantiteRecue: dto.quantite_recue,
        latitudeReception: dto.latitude_reception,
        longitudeReception: dto.longitude_reception,
        dateReception: dto.date_reception
          ? new Date(dto.date_reception)
          : new Date(),
        photosDechargement: photosDechargementUrls,
        produitsRecusIds,
        produitsRecus: produitsScannees.length > 0 ? produitsScannees : undefined,
      });

      const transfertSauvegarde = await transfertRepo.save(transfertTx);

      this.logger.log(
        `Transfert ${transfertSauvegarde.id} → RECEPTION_BROUILLON : ` +
          `quantite_recue=${dto.quantite_recue}, ` +
          `${photosDechargementUrls.length} photo(s), ` +
          `${produitsScannees.length} produit(s) scanné(s).`,
      );

      return {
        transfert: transfertSauvegarde,
        quantite_recue: dto.quantite_recue,
        quantite_brouillon_deduction: dto.quantite_recue,
        nombreProduitsScannees: produitsScannees.length,
      };
    });
  }

  /**
   * Liste les transferts au statut EN_TRANSIT (pour la sélection côté mobile).
   * Filtre optionnel par entrepôt de destination.
   */
  async listerEnTransit(entrepotDestinationId?: string): Promise<Transfert[]> {
    const qb = this.transfertRepository
      .createQueryBuilder('t')
      .leftJoinAndSelect('t.entrepotSource', 'source')
      .leftJoinAndSelect('t.entrepotDestination', 'destination')
      .leftJoinAndSelect('t.produits', 'produits')
      .where('t.statut = :statut', { statut: StatutTransfert.EN_TRANSIT })
      .orderBy('t.date_expedition', 'DESC');

    if (entrepotDestinationId) {
      qb.andWhere('t.entrepot_destination_id = :destId', {
        destId: entrepotDestinationId,
      });
    }

    return qb.getMany();
  }

  /**
   * Tâche 8.4 — Liste les transferts avec possibilité de filtrer par statut.
   * Utilisé notamment par le portail Superadmin pour lister les dossiers
   * sous statut « reception_brouillon » en attente de rapprochement.
   */
  async listerTransferts(filtre?: { statut?: string }): Promise<Transfert[]> {
    const qb = this.transfertRepository
      .createQueryBuilder('t')
      .leftJoinAndSelect('t.entrepotSource', 'source')
      .leftJoinAndSelect('t.entrepotDestination', 'destination')
      .leftJoinAndSelect('t.produits', 'produits')
      .leftJoinAndSelect('t.produitsRecus', 'produitsRecus')
      .orderBy('t.date_mise_a_jour', 'DESC');

    if (filtre?.statut) {
      qb.andWhere('t.statut = :statut', { statut: filtre.statut });
    }

    return qb.getMany();
  }

  async trouverParId(id: string): Promise<Transfert> {
    const transfert = await this.transfertRepository.findOne({
      where: { id },
      relations: {
        entrepotSource: true,
        entrepotDestination: true,
        produits: {
          codeQr: true,
        },
        produitsRecus: {
          codeQr: true,
        },
      },
    });

    if (!transfert) {
      throw new NotFoundException(`Transfert introuvable : ${id}`);
    }

    return transfert;
  }

  /**
   * Tâche 8.5 — Procédure de validation nominale et mise à jour automatique
   * des stocks source et cible.
   *
   * Exécute la double écriture de stock au sein d'une transaction atomique :
   * 1. Vérifie l'existence du transfert et le statut « reception_brouillon ».
   * 2. Vérifie l'égalité stricte : quantite_expediee === quantite_recue.
   * 3. Décrémente définitivement le stock de l'entrepôt source.
   * 4. Incrémente le stock disponible de l'entrepôt destination.
   * 5. Solde à zéro les unites_en_transit sur les produits et les entrepôts.
   * 6. Rattache les produits à l'entrepôt destination avec le statut en_stock.
   * 7. Clôture le transfert en statut « valide » avec horodatage date_validation.
   */
  async validerTransfert(
    id: string,
    adminId?: string,
    commentaire?: string,
  ): Promise<Transfert> {
    const transfert = await this.transfertRepository.findOne({
      where: { id },
      relations: {
        produits: true,
        entrepotSource: true,
        entrepotDestination: true,
      },
    });

    if (!transfert) {
      throw new NotFoundException(`Transfert introuvable : ${id}`);
    }

    if (transfert.statut !== StatutTransfert.RECEPTION_BROUILLON) {
      throw new BadRequestException(
        `Ce transfert ne peut pas être validé : statut actuel « ${transfert.statut} » (attendu: reception_brouillon).`,
      );
    }

    const quantiteExpediee = Number(transfert.quantite_expediee ?? 0);
    const quantiteRecue = Number(transfert.quantite_recue ?? 0);
    const ecart = quantiteRecue - quantiteExpediee;

    if (ecart !== 0 || quantiteExpediee <= 0) {
      throw new BadRequestException(
        `Validation impossible pour le transfert ${id} : un écart de ${ecart} unité(s) a été constaté (expédié: ${quantiteExpediee}, reçu: ${quantiteRecue}). La validation nominale requiert une égalité stricte (écart = 0).`,
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const transfertRepo = manager.getRepository(Transfert);
      const produitRepo = manager.getRepository(Produit);
      const entrepotRepo = manager.getRepository(Entrepot);

      // Verrouiller et charger les entrepôts source et destination
      const [source, destination] = await Promise.all([
        entrepotRepo.findOne({ where: { id: transfert.entrepot_source_id } }),
        entrepotRepo.findOne({ where: { id: transfert.entrepot_destination_id } }),
      ]);

      if (!source || !destination) {
        throw new NotFoundException(
          `Entrepôt source (${transfert.entrepot_source_id}) ou destination (${transfert.entrepot_destination_id}) introuvable.`,
        );
      }

      // ── Double écriture de stock atomique ──
      // Entrepôt source : décrément définitif du stock et remise à zéro du transit
      source.stock_disponible = Math.max(0, (source.stock_disponible ?? 0) - quantiteExpediee);
      source.unites_en_transit = Math.max(0, (source.unites_en_transit ?? 0) - quantiteExpediee);

      // Entrepôt cible : incrément du stock disponible
      destination.stock_disponible = (destination.stock_disponible ?? 0) + quantiteRecue;

      await entrepotRepo.save([source, destination]);

      // ── Mise à jour des produits rattachés ──
      // Soldage du transit, rattachement à l'entrepôt cible et passage en stock
      if (transfert.produits && transfert.produits.length > 0) {
        for (const produit of transfert.produits) {
          produit.unites_en_transit = 0;
          produit.statut_stock = StatutStock.EN_STOCK;
          produit.entrepot_id = destination.id;
          produit.entrepot = destination;
        }
        await produitRepo.save(transfert.produits);
      }

      // ── Clôture nominale du dossier de transfert ──
      const dateValidation = new Date();
      transfert.transitionnerVers(StatutTransfert.VALIDE);
      transfert.date_validation = dateValidation;
      transfert.date_reception = transfert.date_reception ?? dateValidation;
      transfert.commentaire_resolution = commentaire ?? transfert.commentaire_resolution ?? undefined;
      transfert.valide_par = adminId ?? transfert.valide_par ?? undefined;

      const transfertSauvegarde = await transfertRepo.save(transfert);

      this.logger.log(
        `Transfert ${transfertSauvegarde.id} validé avec succès par ${adminId ?? 'SUPERADMIN'}. ` +
          `Stock source (${source.nom}): -${quantiteExpediee}, cible (${destination.nom}): +${quantiteRecue}. ` +
          `${transfert.produits?.length ?? 0} produit(s) rattaché(s) à l’entrepôt destination.`,
      );

      return transfertSauvegarde;
    });
  }

  /**
   * Tâche 8.6 — Déclaration d'une anomalie d'écart par le Superadmin.
   * Déclenchée lorsque l'écart entre expédition et réception est non nul (quantite_recue !== quantite_expediee)
   * ou qu'une non-conformité grave est constatée.
   *
   * Actions atomiques & orchestrées :
   * 1. Analyse de l'écart via `detecterEcartTransfert()`.
   * 2. Évaluation du risque via le moteur `RiskService.evaluerRisqueEcartTransfert()`.
   * 3. Transition du transfert au statut `ANOMALIE` (SANS mouvement de stock définitif).
   * 4. Création d'une `AlerteAnomalie` officielle (type: `ECART_TRANSFERT_STOCK`, gravité: `grave`, couleur: `rouge`).
   * 5. Émission de la notification prioritaire vers le Superadmin.
   */
  async declarerAnomalieEcart(
    id: string,
    dtoOrMotif: DeclareTransferAnomalyDto | string,
    adminId?: string,
    commentaire?: string,
  ): Promise<Transfert> {
    const motif =
      typeof dtoOrMotif === 'string' ? dtoOrMotif : dtoOrMotif.motif;
    const commentaireResolution =
      typeof dtoOrMotif === 'string' ? commentaire : dtoOrMotif.commentaire;
    const forcer =
      typeof dtoOrMotif === 'string' ? false : (dtoOrMotif.forcer_anomalie ?? false);

    if (!motif || !motif.trim()) {
      throw new BadRequestException("Le motif de l'anomalie est obligatoire.");
    }

    const transfert = await this.transfertRepository.findOne({
      where: { id },
      relations: {
        produits: true,
        entrepotSource: true,
        entrepotDestination: true,
      },
    });

    if (!transfert) {
      throw new NotFoundException(`Transfert introuvable : ${id}`);
    }

    if (
      transfert.statut !== StatutTransfert.RECEPTION_BROUILLON &&
      transfert.statut !== StatutTransfert.EN_TRANSIT &&
      !forcer
    ) {
      throw new BadRequestException(
        `Impossible de déclarer une anomalie sur le transfert ${id} : statut actuel « ${transfert.statut} ».`,
      );
    }

    // 1. Détection de l'écart
    const ecartInfo = this.detecterEcartTransfert(transfert);

    // 2. Évaluation du risque via RiskService
    const evaluationRisque = await this.riskService.evaluerRisqueEcartTransfert({
      source: 'ECART_TRANSFERT',
      transfert_id: transfert.id,
      delta: ecartInfo.delta,
      sens: ecartInfo.sens,
      motif: motif.trim(),
    });

    // 3. Mise à jour atomique du statut du transfert (SANS impact sur les stocks réels)
    return this.dataSource.transaction(async (manager) => {
      const transfertRepo = manager.getRepository(Transfert);

      transfert.transitionnerVers(StatutTransfert.ANOMALIE);
      transfert.motif_anomalie = motif.trim();
      transfert.commentaire_resolution =
        commentaireResolution?.trim() ?? undefined;
      transfert.valide_par = adminId ?? undefined;

      const transfertSauvegarde = await transfertRepo.save(transfert);

      // 4. Création officielle de l'alerte d'anomalie et notification prioritaire du Superadmin
      await this.alertesService.creerAlerteEcartTransfert({
        transfertId: transfertSauvegarde.id,
        quantiteExpediee: ecartInfo.quantiteExpediee,
        quantiteRecue: ecartInfo.quantiteRecue,
        ecartQuantite: ecartInfo.ecart,
        entrepotSourceId: transfertSauvegarde.entrepot_source_id,
        entrepotDestinationId: transfertSauvegarde.entrepot_destination_id,
        motifAnomalie: motif.trim(),
        metadata: {
          transfert_id: transfertSauvegarde.id,
          entrepot_source_nom: transfertSauvegarde.entrepotSource?.nom,
          entrepot_destination_nom: transfertSauvegarde.entrepotDestination?.nom,
          score_risque: evaluationRisque.scoreRisque,
          couleur_risque: evaluationRisque.couleur,
          niveau_risque: evaluationRisque.niveau,
          detail_risque: evaluationRisque.detail,
          delta: ecartInfo.delta,
          unites_manquantes: ecartInfo.manquant,
          unites_surnumeraires: ecartInfo.excedentaire,
          sens_ecart: ecartInfo.sens,
          admin_id: adminId,
          commentaire: commentaireResolution,
          date_declaration: new Date().toISOString(),
        },
        notifierSuperadminImmediatement: true,
      });

      this.logger.warn(
        `[ANOMALIE TRANSFERT VALIDÉE] Transfert ${transfertSauvegarde.id} passé en ANOMALIE : écart=${ecartInfo.ecart} (${ecartInfo.sens}), score_risque=${evaluationRisque.scoreRisque} (${evaluationRisque.couleur}). Aucun mouvement de stock appliqué.`,
      );

      return transfertSauvegarde;
    });
  }

  async associerProduitsEnMasse(
    input: AssocierProduitsTransfertInput,
  ): Promise<Transfert> {
    return this.dataSource.transaction(async (manager) => {
      const transfertRepo = manager.getRepository(Transfert);
      const produitRepo = manager.getRepository(Produit);
      const entrepotRepo = manager.getRepository(Entrepot);

      const transfert = await transfertRepo.findOne({
        where: { id: input.transfertId },
        relations: {
          produits: true,
        },
      });

      if (!transfert) {
        throw new NotFoundException(`Transfert introuvable : ${input.transfertId}`);
      }

      const [source, destination] = await Promise.all([
        entrepotRepo.findOne({ where: { id: transfert.entrepot_source_id } }),
        entrepotRepo.findOne({ where: { id: transfert.entrepot_destination_id } }),
      ]);

      if (!source || !destination) {
        throw new NotFoundException(
          'Entrepôt source ou entrepôt destination introuvable.',
        );
      }

      if (source.id === destination.id) {
        throw new BadRequestException(
          "L'entrepôt source et l'entrepôt destination doivent être différents.",
        );
      }

      const uniqueIds = Array.from(new Set(input.produitIds));
      if (uniqueIds.length === 0) {
        throw new BadRequestException(
          'Au moins un produit doit être fourni pour le transfert.',
        );
      }

      const produits = await produitRepo.find({
        where: { id: In(uniqueIds) },
        relations: {
          codeQr: true,
          transferts: true,
        },
      });

      if (produits.length !== uniqueIds.length) {
        throw new NotFoundException(
          'Un ou plusieurs produits spécifiés sont introuvables.',
        );
      }

      let totalUnites = 0;
      for (const produit of produits) {
        produit.verifierEligibiliteDistributionOuTransfert();
        const unites = Math.max(1, produit.unites ?? 1);
        produit.unites_en_transit = (produit.unites_en_transit ?? 0) + unites;
        produit.statut_stock = StatutStock.EN_TRANSIT;
        totalUnites += unites;
      }

      await produitRepo.save(produits);

      const existants = transfert.produits ?? [];
      const mapProduits = new Map<string, Produit>();
      for (const p of existants) {
        mapProduits.set(p.id, p);
      }
      for (const p of produits) {
        mapProduits.set(p.id, p);
      }

      transfert.produits = Array.from(mapProduits.values());
      transfert.quantite_expediee =
        (transfert.quantite_expediee ?? 0) + totalUnites;
      transfert.latitude_expedition =
        input.latitudeExpedition ?? transfert.latitude_expedition;
      transfert.longitude_expedition =
        input.longitudeExpedition ?? transfert.longitude_expedition;
      transfert.date_expedition =
        input.dateExpedition ?? transfert.date_expedition ?? new Date();

      if (
        transfert.statut === StatutTransfert.INITIE &&
        estTransitionTransfertAutorisee(
          transfert.statut,
          StatutTransfert.EN_TRANSIT,
        )
      ) {
        transfert.transitionnerVers(StatutTransfert.EN_TRANSIT);
      }

      return transfertRepo.save(transfert);
    });
  }

  async changerStatut(input: ChangerStatutTransfertInput): Promise<Transfert> {
    return this.dataSource.transaction(async (manager) => {
      const transfertRepo = manager.getRepository(Transfert);
      const produitRepo = manager.getRepository(Produit);

      const transfert = await transfertRepo.findOne({
        where: { id: input.transfertId },
        relations: {
          produits: true,
        },
      });

      if (!transfert) {
        throw new NotFoundException(`Transfert introuvable : ${input.transfertId}`);
      }

      if (
        !estTransitionTransfertAutorisee(
          transfert.statut,
          input.prochainStatut,
        )
      ) {
        throw new BadRequestException(
          `Transition de statut interdite : "${transfert.statut}" -> "${input.prochainStatut}".`,
        );
      }

      transfert.transitionnerVers(input.prochainStatut);

      if (input.quantiteRecue !== undefined) {
        transfert.quantite_recue = input.quantiteRecue;
      }
      if (input.quantiteBrouillonDeduction !== undefined) {
        transfert.quantite_brouillon_deduction =
          input.quantiteBrouillonDeduction;
      }
      if (input.latitudeReception !== undefined) {
        transfert.latitude_reception = input.latitudeReception;
      }
      if (input.longitudeReception !== undefined) {
        transfert.longitude_reception = input.longitudeReception;
      }
      if (
        input.prochainStatut === StatutTransfert.RECEPTION_BROUILLON ||
        input.prochainStatut === StatutTransfert.VALIDE
      ) {
        transfert.date_reception =
          input.dateReception ?? transfert.date_reception ?? new Date();
      }

      if (
        input.prochainStatut === StatutTransfert.VALIDE &&
        transfert.produits &&
        transfert.produits.length > 0
      ) {
        for (const produit of transfert.produits) {
          const unites = Math.max(1, produit.unites ?? 1);
          produit.unites_en_transit = Math.max(
            0,
            (produit.unites_en_transit ?? 0) - unites,
          );
          if (produit.unites_en_transit === 0) {
            produit.statut_stock = StatutStock.EN_STOCK;
          }
        }
        await produitRepo.save(transfert.produits);
      }

      return transfertRepo.save(transfert);
    });
  }

  /**
   * Tâche 8.7 — Procédure d'arbitrage Superadmin : régularisation comptable et physique des stocks.
   *
   * Sur resolve :
   * 1. Vérifie l'existence du transfert et son éligibilité à l'arbitrage (statut ANOMALIE ou RECEPTION_BROUILLON).
   * 2. Extrait le procès-verbal de régularisation obligatoire et la quantité retenue.
   * 3. Dans une transaction atomique :
   *    a. Décrémente définitivement le stock source et solde son transit.
   *    b. Incrémente le stock disponible destination selon la quantité retenue.
   *    c. Rattache les produits à l'entrepôt destination au statut `en_stock` et lève tout litige éventuel.
   *    d. Clôture le transfert au statut `valide` en consignant le PV de régularisation.
   * 4. Clôture l'anomalie en marquant les alertes correspondantes comme traitées (`marquerCommeTraite()`).
   */
  async regulariserTransfert(
    id: string,
    dto: ResolveTransferDto,
    adminId?: string,
  ): Promise<Transfert> {
    const pv = (
      dto.proces_verbal_regularisation ||
      dto.justification ||
      ''
    ).trim();
    if (!pv) {
      throw new BadRequestException(
        'Le procès-verbal de régularisation ou justification est obligatoire pour régulariser le transfert.',
      );
    }

    const transfert = await this.transfertRepository.findOne({
      where: { id },
      relations: {
        produits: true,
        entrepotSource: true,
        entrepotDestination: true,
      },
    });

    if (!transfert) {
      throw new NotFoundException(`Transfert introuvable : ${id}`);
    }

    if (
      transfert.statut !== StatutTransfert.ANOMALIE &&
      transfert.statut !== StatutTransfert.RECEPTION_BROUILLON
    ) {
      throw new BadRequestException(
        `Impossible de régulariser le transfert ${id} : statut actuel « ${transfert.statut} » (attendu: anomalie ou reception_brouillon).`,
      );
    }

    const quantiteExpediee = Number(transfert.quantite_expediee ?? 0);
    const quantiteRetenue =
      dto.quantite_retenue !== undefined
        ? Number(dto.quantite_retenue)
        : Number(transfert.quantite_recue ?? quantiteExpediee);

    return this.dataSource.transaction(async (manager) => {
      const transfertRepo = manager.getRepository(Transfert);
      const produitRepo = manager.getRepository(Produit);
      const entrepotRepo = manager.getRepository(Entrepot);

      // Charger avec verrou les entrepôts source et destination
      const [source, destination] = await Promise.all([
        entrepotRepo.findOne({
          where: { id: transfert.entrepot_source_id },
          lock: { mode: 'pessimistic_write' },
        }),
        entrepotRepo.findOne({
          where: { id: transfert.entrepot_destination_id },
          lock: { mode: 'pessimistic_write' },
        }),
      ]);

      if (!source || !destination) {
        throw new NotFoundException(
          `Entrepôt source (${transfert.entrepot_source_id}) ou destination (${transfert.entrepot_destination_id}) introuvable.`,
        );
      }

      // ── Régularisation comptable et physique des stocks ──
      // Source : décrémente le stock disponible du volume expédié et solde le transit
      source.stock_disponible = Math.max(
        0,
        (source.stock_disponible ?? 0) - quantiteExpediee,
      );
      source.unites_en_transit = Math.max(
        0,
        (source.unites_en_transit ?? 0) - quantiteExpediee,
      );

      // Destination : incrémente le stock disponible de la quantité arbitrée
      destination.stock_disponible =
        (destination.stock_disponible ?? 0) + quantiteRetenue;

      await entrepotRepo.save([source, destination]);

      // ── Mise à jour des produits rattachés ──
      if (transfert.produits && transfert.produits.length > 0) {
        for (const produit of transfert.produits) {
          produit.rattacherAEntrepotEnStock(destination.id);
          produit.leverLitigeTransfert(StatutStock.EN_STOCK);
          produit.unites_en_transit = 0;
        }
        await produitRepo.save(transfert.produits);
      }

      // Si le transfert était en RECEPTION_BROUILLON, on transitionne vers ANOMALIE d'abord
      if (transfert.statut === StatutTransfert.RECEPTION_BROUILLON) {
        transfert.transitionnerVers(StatutTransfert.ANOMALIE);
      }

      transfert.regulariserTransfert({
        procesVerbalRegularisation: pv,
        quantiteRetenue,
        commentaireResolution: dto.commentaire?.trim() || pv,
        validePar: adminId ?? 'SUPERADMIN',
        dateValidation: new Date(),
      });

      const transfertSauvegarde = await transfertRepo.save(transfert);

      // ── Clôture de l'anomalie : marquer les alertes comme traitées ──
      await this.alertesService.marquerCommeTraite(transfertSauvegarde.id, {
        procesVerbal: pv,
        traitePar: adminId ?? 'SUPERADMIN',
        dateResolution: new Date(),
      });

      this.logger.log(
        `[ARBITRAGE RÉGULARISÉ] Transfert ${transfertSauvegarde.id} régularisé par ${adminId ?? 'SUPERADMIN'}. ` +
          `Quantité retenue : ${quantiteRetenue} (expédiée: ${quantiteExpediee}). Stock cible (${destination.nom}): +${quantiteRetenue}. PV consigné.`,
      );

      return transfertSauvegarde;
    });
  }

  /**
   * Tâche 8.7 — Procédure d'arbitrage Superadmin : blocage définitif d'un transfert non conforme.
   *
   * Sur block :
   * 1. Vérifie l'existence du transfert et la présence de la justification obligatoire.
   * 2. Dans une transaction atomique :
   *    a. Passe le statut du transfert à `BLOQUE`.
   *    b. Solde le compteur de transit de l'entrepôt source pour ne pas fausser le monitoring.
   *    c. Verrouille chaque produit/unité en litige (`en_litige_transfert = true`, `statut_stock = BLOQUE`)
   *       pour interdire formellement toute remise en circulation ou distribution.
   *    d. Consigne la justification du blocage et l'administrateur responsable.
   * 3. Maintient l'alerte `ECART_TRANSFERT_STOCK` active (`ouverte` ou `en_cours`) dans le registre des contentieux.
   */
  async bloquerTransfert(
    id: string,
    dto: BlockTransferDto,
    adminId?: string,
  ): Promise<Transfert> {
    const justification = (dto.justification || dto.motif || '').trim();
    if (!justification) {
      throw new BadRequestException(
        'Une justification textuelle est obligatoire pour bloquer définitivement le transfert.',
      );
    }

    const transfert = await this.transfertRepository.findOne({
      where: { id },
      relations: {
        produits: true,
        entrepotSource: true,
        entrepotDestination: true,
      },
    });

    if (!transfert) {
      throw new NotFoundException(`Transfert introuvable : ${id}`);
    }

    if (
      transfert.statut !== StatutTransfert.ANOMALIE &&
      transfert.statut !== StatutTransfert.RECEPTION_BROUILLON &&
      transfert.statut !== StatutTransfert.EN_TRANSIT
    ) {
      throw new BadRequestException(
        `Impossible de bloquer le transfert ${id} : statut actuel « ${transfert.statut} ».`,
      );
    }

    const quantiteExpediee = Number(transfert.quantite_expediee ?? 0);

    return this.dataSource.transaction(async (manager) => {
      const transfertRepo = manager.getRepository(Transfert);
      const produitRepo = manager.getRepository(Produit);
      const entrepotRepo = manager.getRepository(Entrepot);

      // Verrouiller l'entrepôt source pour annuler le transit en cours
      const source = await entrepotRepo.findOne({
        where: { id: transfert.entrepot_source_id },
        lock: { mode: 'pessimistic_write' },
      });

      if (source) {
        source.unites_en_transit = Math.max(
          0,
          (source.unites_en_transit ?? 0) - quantiteExpediee,
        );
        await entrepotRepo.save(source);
      }

      // Verrouiller formellement les produits en litige
      if (transfert.produits && transfert.produits.length > 0) {
        for (const produit of transfert.produits) {
          produit.verrouillerEnLitigeTransfert(justification);
        }
        await produitRepo.save(transfert.produits);
      }

      // Si le transfert n'est pas encore en ANOMALIE, transitionner vers ANOMALIE d'abord
      if (transfert.statut !== StatutTransfert.ANOMALIE) {
        transfert.transitionnerVers(StatutTransfert.ANOMALIE);
      }

      transfert.bloquerTransfert({
        justification,
        commentaireResolution: dto.commentaire?.trim() || justification,
        validePar: adminId ?? 'SUPERADMIN',
        dateValidation: new Date(),
      });

      const transfertSauvegarde = await transfertRepo.save(transfert);

      // Maintien de l'alerte active dans le registre des contentieux
      await this.alertesService.maintenirAlerteActive(transfertSauvegarde.id, {
        justificationBlocage: justification,
        traitePar: adminId ?? 'SUPERADMIN',
      });

      this.logger.warn(
        `[TRANSFERT BLOQUÉ] Transfert ${transfertSauvegarde.id} définitivement bloqué par ${adminId ?? 'SUPERADMIN'}. ` +
          `Unités verrouillées en litige : ${transfert.produits?.length ?? 0}. Justification : "${justification}". Alerte maintenue en contentieux.`,
      );

      return transfertSauvegarde;
    });
  }
}