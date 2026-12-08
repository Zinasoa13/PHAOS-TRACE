import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';

import {
  EtapeExpedition,
  Expedition,
  PhotoPreuveExpedition,
  StatutExpedition,
} from '../entities/expedition.entity';
import { ExpeditionProduit } from '../entities/expedition-produit.entity';
import { Produit, StatutStock } from '../../products/entities/produit.entity';
import { CodeQR } from '../../qr/entities/code-qr.entity';
import { DepartExpeditionDto } from '../dto/depart-expedition.dto';
import { LivraisonExpeditionDto } from '../dto/livraison-expedition.dto';
import { CreateOrderDiscrepancyDto } from '../dto/create-order-discrepancy.dto';
import {
  BloquerExpeditionDto,
  TraiterExpeditionDto,
} from '../dto/arbitrage-expedition.dto';
import { DolibarrService } from '../../dolibarr/dolibarr/dolibarr.service';
import { DolibarrSyncQueue } from '../../dolibarr/infrastructure/dolibarr-sync.processor';

export interface AlerteEcartLivraisonExpedition {
  id: string;
  type: 'ECART_LIVRAISON_COMMANDE';
  gravite: 'grave';
  couleur: 'rouge';
  statut_alerte: 'ouverte' | 'en_litige' | 'resolue';
  expedition_id: string;
  reference_dolibarr: string;
  bon_livraison_ref: string | null;
  motif: string;
  commentaire?: string;
  pv_arbitrage?: string;
  justification_blocage?: string;
  quantite_reference_brouillon: number;
  quantite_constatee: number;
  ecart_absolu: number;
  ecart_signe: number;
  nature_ecart: 'manquant' | 'excedentaire' | 'conforme';
  score_risque: number;
  niveau_severite: 'CRITIQUE' | 'ELEVE' | 'MOYEN';
  details_unites: Array<{
    produit_id?: string;
    numero_serie?: string;
    modele?: string;
    quantite: number;
  }>;
  pieces_justificatives: {
    photos_chargement: PhotoPreuveExpedition[];
    photos_livraison: PhotoPreuveExpedition[];
  };
  date_creation: Date;
  date_resolution?: Date;
}

@Injectable()
export class ExpeditionsService {
  private readonly logger = new Logger(ExpeditionsService.name);
  private readonly storageDir: string;
  private readonly alertes = new Map<string, AlerteEcartLivraisonExpedition>();

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Expedition)
    private readonly expeditionRepository: Repository<Expedition>,
    @InjectRepository(ExpeditionProduit)
    private readonly expeditionProduitRepository: Repository<ExpeditionProduit>,
    @InjectRepository(Produit)
    private readonly produitRepository: Repository<Produit>,
    @InjectRepository(CodeQR)
    private readonly codeQrRepository: Repository<CodeQR>,
    private readonly eventEmitter: EventEmitter2,
    private readonly dolibarrService: DolibarrService,
    private readonly dolibarrSyncQueue: DolibarrSyncQueue,
  ) {
    const configuredPath =
      process.env.EXPEDITION_STORAGE_PATH || 'uploads/expeditions';
    this.storageDir = path.resolve(process.cwd(), configuredPath);
  }

  private async persisterPhoto(
    buffer: Buffer,
    mimetype: string,
    prefixe: string,
  ): Promise<string> {
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
    const ext = mimetype.includes('png') ? 'png' : 'jpg';
    const nomFichier = `${prefixe}-${Date.now()}-${randomUUID()}.${ext}`;
    await fs.promises.writeFile(path.join(this.storageDir, nomFichier), buffer);
    return `/uploads/expeditions/${nomFichier}`;
  }

  private async chargerExpeditionAvecProduits(expeditionId: string) {
    const expedition = await this.expeditionRepository.findOne({
      where: { id: expeditionId },
      relations: {
        produits: { produit: true, codeQr: true },
      },
    });
    if (!expedition) {
      throw new NotFoundException(
        `Expédition introuvable avec l'identifiant "${expeditionId}".`,
      );
    }
    return expedition;
  }

  private extraireReferencesEtUnites(expedition: Expedition) {
    const referencesProduits: string[] = [];
    const detailsUnites = (expedition.produits ?? []).map((ep) => {
      if (ep.produit?.numero_serie) {
        referencesProduits.push(ep.produit.numero_serie);
      }
      return {
        produit_id: ep.produit?.id,
        numero_serie: ep.produit?.numero_serie,
        modele: ep.produit?.modele,
        quantite: ep.quantite ?? 1,
      };
    });
    return { referencesProduits, detailsUnites };
  }

  private verifierProduitsNonVerrouilles(produits: Produit[]): void {
    for (const produit of produits) {
      if (produit.peutEtreDistribueOuTransfere() === false) {
        throw new BadRequestException(
          `Action refusée : le produit "${produit.numero_serie}" est verrouillé en litige.`,
        );
      }
    }
  }

  async listerExpeditions(statut?: StatutExpedition): Promise<Expedition[]> {
    return this.expeditionRepository.find({
      where: statut ? { statut } : undefined,
      relations: { produits: { produit: true, codeQr: true } },
      order: { date_creation: 'DESC' },
    });
  }

  async listerProduitsDisponiblesPourExpedition(): Promise<Produit[]> {
    const produits = await this.produitRepository.find({
      where: { statut_stock: StatutStock.EN_STOCK },
      order: { date_creation: 'DESC' },
    });
    return produits.filter((p) => p.peutEtreDistribueOuTransfere() !== false);
  }

  async listerExpeditionsEnTransit(): Promise<Expedition[]> {
    return this.expeditionRepository.find({
      where: { statut: StatutExpedition.EN_COURS },
      relations: {
        produits: { produit: true, codeQr: true },
      },
      order: { date_mise_a_jour: 'DESC' },
    });
  }

  async listerBrouillonsLivraison(): Promise<Expedition[]> {
    return this.expeditionRepository.find({
      where: { statut: StatutExpedition.LIVRE },
      relations: {
        produits: { produit: true, codeQr: true },
      },
      order: { date_livraison: 'DESC' },
    });
  }

  listerAlertesEcartLivraison(): AlerteEcartLivraisonExpedition[] {
    return Array.from(this.alertes.values());
  }

  async declarerDepartExpedition(
    dto: DepartExpeditionDto,
    fichiers: Express.Multer.File[],
    agentId?: string,
  ) {
    if (!fichiers?.length) {
      throw new BadRequestException(
        'Au moins une photo de chargement est obligatoire.',
      );
    }
    if (
      typeof dto.latitude_depart !== 'number' ||
      typeof dto.longitude_depart !== 'number' ||
      Number.isNaN(dto.latitude_depart) ||
      Number.isNaN(dto.longitude_depart)
    ) {
      throw new BadRequestException(
        'Les coordonnées GPS de départ sont obligatoires.',
      );
    }

    const produitIds = Array.from(new Set(dto.produit_ids ?? []));
    const produits =
      produitIds.length > 0
        ? await this.produitRepository.find({ where: { id: In(produitIds) } })
        : [];

    if (produitIds.length > 0 && produits.length !== produitIds.length) {
      throw new NotFoundException(
        'Un ou plusieurs produits sélectionnés sont introuvables.',
      );
    }
    this.verifierProduitsNonVerrouilles(produits);

    const photosChargement: PhotoPreuveExpedition[] = [];
    for (let i = 0; i < fichiers.length; i += 1) {
      const f = fichiers[i];
      const meta = dto.photos_meta?.[i];
      photosChargement.push({
        id: meta?.id || randomUUID(),
        url: await this.persisterPhoto(f.buffer, f.mimetype, 'exp-depart'),
        type_mime: f.mimetype || 'image/jpeg',
        date_capture: meta?.date_capture || new Date().toISOString(),
        legendaire: meta?.legendaire || meta?.vue || `Chargement #${i + 1}`,
      });
    }

    const horodatageServeur = new Date();
    const referenceExpedition =
      dto.reference_expedition?.trim() ||
      `EXP-${horodatageServeur.getTime()}-${randomUUID().slice(0, 6).toUpperCase()}`;
    const entrepotSourceId =
      dto.entrepot_source_id || produits[0]?.entrepot_id || null;
    const quantiteExpediee =
      produits.length > 0
        ? produits.length
        : Math.max(1, dto.quantite_expediee ?? 1);
    const referencesProduits = produits
      .map((p) => p.numero_serie)
      .filter((ref): ref is string => Boolean(ref));

    const tx = await this.dataSource.transaction(async (manager) => {
      const expRepo = manager.getRepository(Expedition);
      const expProdRepo = manager.getRepository(ExpeditionProduit);
      const prodRepo = manager.getRepository(Produit);

      const expedition = await expRepo.save(
        expRepo.create({
          reference_expedition: referenceExpedition,
          agent_id: agentId ?? null,
          entrepot_source_id: entrepotSourceId,
          entrepot_destination_id: dto.entrepot_destination_id ?? null,
          etape: EtapeExpedition.DEBUT_EXPEDITION,
          statut: StatutExpedition.EN_COURS,
          quantite_expediee: quantiteExpediee,
          quantite_livree: 0,
          quantite_brouillon_deduction: 0,
          photos_chargement: photosChargement,
          photos_livraison: [],
          latitude_depart: dto.latitude_depart,
          longitude_depart: dto.longitude_depart,
          precision_gps_depart: dto.precision_gps_depart,
          date_depart: horodatageServeur,
        }),
      );

      let totalUnitesTransit = 0;
      if (produits.length > 0) {
        const expProduits: ExpeditionProduit[] = [];
        for (const produit of produits) {
          produit.unites_en_transit = (produit.unites_en_transit ?? 0) + 1;
          produit.statut_stock = StatutStock.EN_TRANSIT;
          totalUnitesTransit += 1;
          expProduits.push(
            expProdRepo.create({
              expedition_id: expedition.id,
              produit_id: produit.id,
              quantite: 1,
            }),
          );
        }
        await prodRepo.save(produits);
        await expProdRepo.save(expProduits);
      } else {
        totalUnitesTransit = quantiteExpediee;
      }

      return {
        expedition,
        unites_en_transit: totalUnitesTransit,
        nombre_photos: photosChargement.length,
        horodatage_serveur: horodatageServeur,
      };
    });

    let dolibarrSynchronise = false;
    let dolibarrEnFileAttente = false;
    try {
      await this.dolibarrService.passerCommandeEnExpedition(
        tx.expedition.id,
        tx.expedition.reference_expedition,
        { unitesEnTransit: tx.unites_en_transit, referencesProduits },
      );
      dolibarrSynchronise = true;
    } catch (err: unknown) {
      this.dolibarrSyncQueue.enfilerPassageEnExpedition(
        {
          commandeId: tx.expedition.id,
          expeditionId: tx.expedition.id,
          dolibarrRef: tx.expedition.reference_expedition,
          unitesEnTransit: tx.unites_en_transit,
          referencesProduits,
        },
        err instanceof Error ? err.message : String(err),
      );
      dolibarrEnFileAttente = true;
    }

    this.eventEmitter.emit('expedition.depart.valide', {
      expeditionId: tx.expedition.id,
      referenceExpedition: tx.expedition.reference_expedition,
      unitesEnTransit: tx.unites_en_transit,
      agentId,
      dolibarrSynchronise,
      dolibarrEnFileAttente,
    });

    return {
      ...tx,
      dolibarr_synchronise: dolibarrSynchronise,
      dolibarr_en_file_attente: dolibarrEnFileAttente,
    };
  }

  async declarerLivraisonExpedition(
    dto: LivraisonExpeditionDto,
    fichiers: Express.Multer.File[],
    _agentId?: string,
  ) {
    if (!fichiers?.length) {
      throw new BadRequestException(
        'Au moins une photo de livraison est obligatoire.',
      );
    }
    if (
      typeof dto.latitude_arrivee !== 'number' ||
      typeof dto.longitude_arrivee !== 'number' ||
      Number.isNaN(dto.latitude_arrivee) ||
      Number.isNaN(dto.longitude_arrivee)
    ) {
      throw new BadRequestException(
        "Les coordonnées GPS d'arrivée sont obligatoires.",
      );
    }

    const expedition = await this.chargerExpeditionAvecProduits(
      dto.expedition_id,
    );
    if (expedition.statut !== StatutExpedition.EN_COURS) {
      throw new BadRequestException(
        `Livraison impossible : statut actuel « ${expedition.statut} ».`,
      );
    }

    const photosLivraison: PhotoPreuveExpedition[] = [];
    for (let i = 0; i < fichiers.length; i += 1) {
      const f = fichiers[i];
      const meta = dto.photos_meta?.[i];
      photosLivraison.push({
        id: meta?.id || randomUUID(),
        url: await this.persisterPhoto(f.buffer, f.mimetype, 'exp-livraison'),
        type_mime: f.mimetype || 'image/jpeg',
        date_capture: meta?.date_capture || new Date().toISOString(),
        legendaire: meta?.legendaire || meta?.vue || `Livraison #${i + 1}`,
      });
    }

    const horodatageServeur = new Date();
    const { referencesProduits } = this.extraireReferencesEtUnites(expedition);

    const tx = await this.dataSource.transaction(async (manager) => {
      const expRepo = manager.getRepository(Expedition);
      const prodRepo = manager.getRepository(Produit);

      let totalUnites = 0;
      const produitsMaj: Produit[] = [];
      for (const ep of expedition.produits ?? []) {
        const qte = Math.max(1, ep.quantite ?? 1);
        totalUnites += qte;
        if (ep.produit) {
          ep.produit.unites_en_transit = Math.max(
            0,
            (ep.produit.unites_en_transit ?? 0) - qte,
          );
          produitsMaj.push(ep.produit);
        }
      }
      if (produitsMaj.length > 0) await prodRepo.save(produitsMaj);

      const qteConstatee =
        typeof dto.quantite_livree === 'number' && dto.quantite_livree > 0
          ? dto.quantite_livree
          : totalUnites > 0
            ? totalUnites
            : expedition.quantite_expediee;

      expedition.photos_livraison = [
        ...(expedition.photos_livraison ?? []),
        ...photosLivraison,
      ];
      expedition.etape = EtapeExpedition.LIVRAISON;
      expedition.statut = StatutExpedition.LIVRE;
      expedition.quantite_livree = qteConstatee;
      expedition.quantite_brouillon_deduction = qteConstatee;
      expedition.latitude_arrivee = dto.latitude_arrivee;
      expedition.longitude_arrivee = dto.longitude_arrivee;
      expedition.precision_gps_arrivee = dto.precision_gps_arrivee;
      expedition.date_arrivee = horodatageServeur;
      expedition.date_livraison = horodatageServeur;

      const expSauvegardee = await expRepo.save(expedition);

      return {
        expedition: expSauvegardee,
        quantite_livree: qteConstatee,
        quantite_brouillon_deduction: qteConstatee,
        nombre_photos_livraison: photosLivraison.length,
        horodatage_serveur: horodatageServeur,
      };
    });

    let dolibarrNotifie = false;
    let dolibarrEnFileAttente = false;
    let bonLivraisonRef = tx.expedition.bon_livraison_dolibarr_ref ?? null;
    let bonLivraisonUrl = tx.expedition.bon_livraison_url ?? null;

    try {
      const bl = await this.dolibarrService.marquerCommandeDelivreeEtRecupererBL(
        tx.expedition.id,
        tx.expedition.reference_expedition,
        {
          quantiteLivree: tx.quantite_brouillon_deduction,
          referenceRecepisse: dto.reference_recepisse,
          nomReceptionnaire: dto.nom_receptionnaire,
        },
      );
      dolibarrNotifie = true;
      bonLivraisonRef = bl.bonLivraisonRef;
      bonLivraisonUrl = bl.bonLivraisonUrl ?? null;
      await this.expeditionRepository.update(
        { id: tx.expedition.id },
        {
          bon_livraison_dolibarr_ref: bonLivraisonRef,
          bon_livraison_url: bonLivraisonUrl,
        },
      );
    } catch (err: unknown) {
      this.dolibarrSyncQueue.enfilerLivraisonEtBonLivraison(
        {
          commandeId: tx.expedition.id,
          expeditionId: tx.expedition.id,
          dolibarrRef: tx.expedition.reference_expedition,
          quantiteLivree: tx.quantite_brouillon_deduction,
          referenceRecepisse: dto.reference_recepisse,
          nomReceptionnaire: dto.nom_receptionnaire,
          referencesProduits,
        },
        err instanceof Error ? err.message : String(err),
      );
      dolibarrEnFileAttente = true;
    }

    this.eventEmitter.emit('expedition.livraison.brouillon_cree', {
      expeditionId: tx.expedition.id,
      referenceExpedition: tx.expedition.reference_expedition,
      bonLivraisonRef,
      bonLivraisonUrl,
      quantiteLivree: tx.quantite_livree,
      quantiteBrouillonDeduction: tx.quantite_brouillon_deduction,
      dateLivraison: horodatageServeur,
      dolibarrNotifie,
      dolibarrEnFileAttente,
    });

    return {
      ...tx,
      bon_livraison_dolibarr_ref: bonLivraisonRef,
      bon_livraison_url: bonLivraisonUrl,
      dolibarr_notifie: dolibarrNotifie,
      dolibarr_en_file_attente: dolibarrEnFileAttente,
    };
  }

  private async finaliserStockEtDolibarr(
    expedition: Expedition,
    quantiteDeduite: number,
    bonLivraisonRef: string | null,
    options: {
      prochainStatutStockProduit: StatutStock;
      prochainStatutExpedition: StatutExpedition;
      pvArbitrage?: string;
    },
  ) {
    const { referencesProduits } = this.extraireReferencesEtUnites(expedition);

    const tx = await this.dataSource.transaction(async (manager) => {
      const expRepo = manager.getRepository(Expedition);
      const prodRepo = manager.getRepository(Produit);
      const qrRepo = manager.getRepository(CodeQR);

      let produitsMisAJour = 0;
      let qrCodesMisAJour = 0;

      for (const ep of expedition.produits ?? []) {
        const qte = Math.max(1, ep.quantite ?? 1);
        if (ep.produit) {
          ep.produit.unites_en_transit = Math.max(
            0,
            (ep.produit.unites_en_transit ?? 0) - qte,
          );
          ep.produit.statut_stock = options.prochainStatutStockProduit;
          if (expedition.entrepot_destination_id) {
            ep.produit.entrepot_id = expedition.entrepot_destination_id;
          }
          await prodRepo.save(ep.produit);
          produitsMisAJour += 1;
        }
        if (ep.codeQr) {
          (ep.codeQr as unknown as Record<string, unknown>).statut = 'en_stock';
          await qrRepo.save(ep.codeQr);
          qrCodesMisAJour += 1;
        }
      }

      expedition.statut = options.prochainStatutExpedition;
      expedition.etape = EtapeExpedition.LIVRAISON;
      expedition.quantite_brouillon_deduction = 0;
      if (bonLivraisonRef) {
        expedition.bon_livraison_dolibarr_ref = bonLivraisonRef;
      }
      if (options.pvArbitrage) {
        expedition.motif_blocage = undefined;
      }
      await expRepo.save(expedition);

      return { produitsMisAJour, qrCodesMisAJour };
    });

    let dolibarrStockDecremente = false;
    let dolibarrEnFileAttente = false;
    try {
      await this.dolibarrService.decrementerStockDefinitif(
        expedition.id,
        expedition.reference_expedition,
        { bonLivraisonRef, quantiteDeduite, referencesProduits },
      );
      dolibarrStockDecremente = true;
    } catch (err: unknown) {
      this.dolibarrSyncQueue.enfilerDecrementStockDefinitif(
        {
          commandeId: expedition.id,
          expeditionId: expedition.id,
          dolibarrRef: expedition.reference_expedition,
          bonLivraisonRef,
          quantiteDeduite,
          referencesProduits,
        },
        err instanceof Error ? err.message : String(err),
      );
      dolibarrEnFileAttente = true;
    }

    return { ...tx, dolibarrStockDecremente, dolibarrEnFileAttente };
  }

  async validerExpeditionNominal(
    expeditionId: string,
    payload: { quantiteBlDolibarr?: number; bonLivraisonRef?: string | null },
    superadminId?: string,
  ) {
    const expedition = await this.chargerExpeditionAvecProduits(expeditionId);
    const brouillon = Number(expedition.quantite_brouillon_deduction ?? 0);
    const quantiteBl =
      typeof payload.quantiteBlDolibarr === 'number'
        ? payload.quantiteBlDolibarr
        : Number(expedition.quantite_livree ?? brouillon);

    if (brouillon <= 0 || quantiteBl !== brouillon) {
      throw new BadRequestException(
        `Validation nominale refusée : écart détecté (BL=${quantiteBl}, brouillon=${brouillon}).`,
      );
    }

    const res = await this.finaliserStockEtDolibarr(
      expedition,
      quantiteBl,
      payload.bonLivraisonRef ?? expedition.bon_livraison_dolibarr_ref ?? null,
      {
        prochainStatutStockProduit: StatutStock.EN_STOCK,
        prochainStatutExpedition: StatutExpedition.VALIDE,
      },
    );

    this.eventEmitter.emit('expedition.livraison.validee', {
      expeditionId: expedition.id,
      referenceExpedition: expedition.reference_expedition,
      quantiteValidee: quantiteBl,
      valideePar: superadminId,
      ...res,
    });

    return {
      expeditionId: expedition.id,
      statutExpedition: StatutExpedition.VALIDE,
      quantiteBrouillonDeduction: 0 as const,
      unitesEnTransit: 0 as const,
      ...res,
    };
  }

  async declarerAnomalieLivraison(
    expeditionId: string,
    dto: CreateOrderDiscrepancyDto,
    _superadminId?: string,
  ) {
    const expedition = await this.chargerExpeditionAvecProduits(expeditionId);
    const refQte = Number(
      expedition.quantite_brouillon_deduction || expedition.quantite_livree || 0,
    );
    const qteConstatee = Number(dto.quantite_constatee ?? 0);
    const ecartSigne = qteConstatee - refQte;
    const ecartAbsolu = Math.abs(ecartSigne);
    const natureEcart: 'manquant' | 'excedentaire' | 'conforme' =
      ecartSigne < 0 ? 'manquant' : ecartSigne > 0 ? 'excedentaire' : 'conforme';

    const ratio = refQte > 0 ? ecartAbsolu / refQte : 1;
    const scoreRisque = Math.min(
      100,
      Math.max(25, Math.round(40 + ratio * 50 + Math.min(10, ecartAbsolu * 2))),
    );
    const niveauSeverite: 'CRITIQUE' | 'ELEVE' | 'MOYEN' =
      scoreRisque >= 75 || natureEcart === 'manquant' ? 'CRITIQUE' : 'ELEVE';

    const { detailsUnites } = this.extraireReferencesEtUnites(expedition);

    const alerte: AlerteEcartLivraisonExpedition = {
      id: randomUUID(),
      type: 'ECART_LIVRAISON_COMMANDE',
      gravite: 'grave',
      couleur: 'rouge',
      statut_alerte: 'ouverte',
      expedition_id: expedition.id,
      reference_dolibarr: expedition.reference_expedition,
      bon_livraison_ref: expedition.bon_livraison_dolibarr_ref ?? null,
      motif: dto.motif.trim(),
      commentaire: dto.commentaire?.trim() || undefined,
      quantite_reference_brouillon: refQte,
      quantite_constatee: qteConstatee,
      ecart_absolu: ecartAbsolu,
      ecart_signe: ecartSigne,
      nature_ecart: natureEcart,
      score_risque: scoreRisque,
      niveau_severite: niveauSeverite,
      details_unites: detailsUnites,
      pieces_justificatives: {
        photos_chargement: expedition.photos_chargement ?? [],
        photos_livraison: expedition.photos_livraison ?? [],
      },
      date_creation: new Date(),
    };

    expedition.motif_blocage = `[ECART_LIVRAISON_COMMANDE | ${natureEcart.toUpperCase()} | Risque ${scoreRisque}/100] ${dto.motif.trim()}`;
    await this.expeditionRepository.save(expedition);
    this.alertes.set(expedition.id, alerte);

    this.eventEmitter.emit('alerte.ecart_livraison.creee', alerte);
    this.eventEmitter.emit('expedition.anomalie.declaree', alerte);

    return {
      expeditionId: expedition.id,
      alerte,
      stock_physique_modifie: false as const,
      horodatage_serveur: new Date(),
    };
  }

  async traiterExpeditionArbitrage(
    expeditionId: string,
    dto: TraiterExpeditionDto,
    superadminId?: string,
  ) {
    const expedition = await this.chargerExpeditionAvecProduits(expeditionId);
    const quantiteDeduite =
      typeof dto.quantite_validee === 'number'
        ? dto.quantite_validee
        : Number(
            expedition.quantite_brouillon_deduction ||
              expedition.quantite_livree ||
              0,
          );

    const res = await this.finaliserStockEtDolibarr(
      expedition,
      quantiteDeduite,
      expedition.bon_livraison_dolibarr_ref ?? null,
      {
        prochainStatutStockProduit: StatutStock.EN_STOCK,
        prochainStatutExpedition: StatutExpedition.VALIDE,
        pvArbitrage: dto.pv_arbitrage.trim(),
      },
    );

    const alerte = this.alertes.get(expedition.id);
    if (alerte) {
      alerte.statut_alerte = 'resolue';
      alerte.pv_arbitrage = dto.pv_arbitrage.trim();
      if (dto.commentaire?.trim()) alerte.commentaire = dto.commentaire.trim();
      alerte.date_resolution = new Date();
      this.alertes.set(expedition.id, alerte);
    }

    this.logger.log(
      `[ARBITRAGE TRAITER] Expédition ${expedition.id} | PV=${dto.pv_arbitrage} | Qté=${quantiteDeduite} | Superadmin=${superadminId ?? 'N/A'}`,
    );

    this.eventEmitter.emit('expedition.arbitrage.traitee', {
      expeditionId: expedition.id,
      statutExpedition: StatutExpedition.VALIDE,
      pvArbitrage: dto.pv_arbitrage.trim(),
      quantiteDeduite,
      alerteResolue: Boolean(alerte),
      ...res,
    });

    return {
      expeditionId: expedition.id,
      statutExpedition: StatutExpedition.VALIDE,
      pvArbitrage: dto.pv_arbitrage.trim(),
      quantiteBrouillonDeduction: 0 as const,
      unitesEnTransit: 0 as const,
      alerteStatut: 'resolue' as const,
      ...res,
    };
  }

  async bloquerExpeditionArbitrage(
    expeditionId: string,
    dto: BloquerExpeditionDto,
    superadminId?: string,
  ) {
    const expedition = await this.chargerExpeditionAvecProduits(expeditionId);
    const justification = dto.justification.trim();
    const motifComplet = dto.commentaire?.trim()
      ? `${justification} — ${dto.commentaire.trim()}`
      : justification;

    let produitsVerrouilles = 0;

    await this.dataSource.transaction(async (manager) => {
      const expRepo = manager.getRepository(Expedition);
      const prodRepo = manager.getRepository(Produit);

      for (const ep of expedition.produits ?? []) {
        if (ep.produit) {
          ep.produit.verrouillerEnLitigeTransfert(motifComplet);
          await prodRepo.save(ep.produit);
          produitsVerrouilles += 1;
        }
      }

      expedition.statut = StatutExpedition.BLOQUE;
      expedition.motif_blocage = motifComplet;
      await expRepo.save(expedition);
    });

    const alerte = this.alertes.get(expedition.id);
    if (alerte) {
      alerte.statut_alerte = 'en_litige';
      alerte.justification_blocage = justification;
      if (dto.commentaire?.trim()) alerte.commentaire = dto.commentaire.trim();
      this.alertes.set(expedition.id, alerte);
    }

    this.logger.warn(
      `[ARBITRAGE BLOQUER] Expédition ${expedition.id} | Statut=bloque | Produits verrouillés=${produitsVerrouilles} | Superadmin=${superadminId ?? 'N/A'}`,
    );

    this.eventEmitter.emit('expedition.arbitrage.bloquee', {
      expeditionId: expedition.id,
      statutExpedition: StatutExpedition.BLOQUE,
      justification,
      produitsVerrouilles,
      alerteStatut: 'en_litige',
    });

    return {
      expeditionId: expedition.id,
      statutExpedition: StatutExpedition.BLOQUE,
      justification,
      produitsVerrouilles,
      alerteStatut: 'en_litige' as const,
    };
  }
}
