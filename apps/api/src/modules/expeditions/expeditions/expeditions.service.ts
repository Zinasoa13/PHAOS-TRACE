import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';

import {
  Expedition,
  PhotoPreuveExpedition,
} from '../entities/expedition.entity';
import { Commande } from '../../commandes/entities/commande.entity';
import { CommandeProduit } from '../../commandes/entities/commande-produit.entity';
import {
  EtapeExpedition,
  StatutCommande,
  StatutExpedition,
} from '../../commandes/enums/commande-expedition.enum';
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

export interface AlerteEcartLivraisonCommande {
  id: string;
  type: 'ECART_LIVRAISON_COMMANDE';
  gravite: 'grave';
  couleur: 'rouge';
  statut_alerte: 'ouverte' | 'en_litige' | 'resolue';
  expedition_id: string;
  commande_id: string;
  reference_dolibarr: string;
  bon_commande_ref: string;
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
    quantite_reservee: number;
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
  private readonly alertes = new Map<string, AlerteEcartLivraisonCommande>();

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Expedition)
    private readonly expeditionRepository: Repository<Expedition>,
    @InjectRepository(Commande)
    private readonly commandeRepository: Repository<Commande>,
    @InjectRepository(CommandeProduit)
    private readonly commandeProduitRepository: Repository<CommandeProduit>,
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

  private async chargerExpeditionAvecCommande(expeditionId: string) {
    const expedition = await this.expeditionRepository.findOne({
      where: { id: expeditionId },
      relations: {
        commande: {
          produitsReserves: { produit: true, codeQr: true },
        },
      },
    });
    if (!expedition || !expedition.commande) {
      throw new NotFoundException(
        `Expédition introuvable avec l'identifiant "${expeditionId}".`,
      );
    }
    return expedition;
  }

  private extraireReferencesEtUnites(commande: Commande) {
    const referencesProduits: string[] = [];
    const detailsUnites = (commande.produitsReserves ?? []).map((cp) => {
      if (cp.produit?.numero_serie) {
        referencesProduits.push(cp.produit.numero_serie);
      }
      return {
        produit_id: cp.produit?.id,
        numero_serie: cp.produit?.numero_serie,
        modele: cp.produit?.modele,
        quantite_reservee: cp.quantite_reservee ?? 1,
      };
    });
    return { referencesProduits, detailsUnites };
  }

  private verifierProduitsNonVerrouilles(commande: Commande): void {
    for (const cp of commande.produitsReserves ?? []) {
      if (cp.produit?.peutEtreDistribueOuTransfere() === false) {
        throw new BadRequestException(
          `Action refusée : le produit "${cp.produit.numero_serie}" est verrouillé en litige.`,
        );
      }
    }
  }

  async listerCommandesPretesExpedition(): Promise<Commande[]> {
    return this.commandeRepository.find({
      where: { statut_commande: StatutCommande.VALIDEE },
      relations: { produitsReserves: { produit: true, codeQr: true } },
      order: { date_commande: 'DESC' },
    });
  }

  async listerCommandesEnTransit(): Promise<Commande[]> {
    return this.commandeRepository.find({
      where: { statut_commande: StatutCommande.EN_COURS_EXPEDITION },
      relations: {
        expeditions: true,
        produitsReserves: { produit: true, codeQr: true },
      },
      order: { date_mise_a_jour: 'DESC' },
    });
  }

  async listerBrouillonsLivraison(): Promise<Expedition[]> {
    return this.expeditionRepository.find({
      where: { statut: StatutExpedition.LIVRE },
      relations: {
        commande: { produitsReserves: { produit: true, codeQr: true } },
      },
      order: { date_livraison: 'DESC' },
    });
  }

  listerAlertesEcartLivraison(): AlerteEcartLivraisonCommande[] {
    return Array.from(this.alertes.values());
  }

  async declarerDepartExpedition(
    dto: DepartExpeditionDto,
    fichiers: Express.Multer.File[],
    agentId?: string,
  ) {
    if (!fichiers?.length) {
      throw new BadRequestException('Au moins une photo de chargement est obligatoire.');
    }
    if (
      typeof dto.latitude_depart !== 'number' ||
      typeof dto.longitude_depart !== 'number' ||
      Number.isNaN(dto.latitude_depart) ||
      Number.isNaN(dto.longitude_depart)
    ) {
      throw new BadRequestException('Les coordonnées GPS de départ sont obligatoires.');
    }

    const commande = await this.commandeRepository.findOne({
      where: { id: dto.commande_id },
      relations: { produitsReserves: { produit: true, codeQr: true } },
    });
    if (!commande) {
      throw new NotFoundException(`Commande "${dto.commande_id}" introuvable.`);
    }
    if (commande.statut_commande !== StatutCommande.VALIDEE) {
      throw new BadRequestException(
        `Statut de commande invalide (${commande.statut_commande}).`,
      );
    }
    this.verifierProduitsNonVerrouilles(commande);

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
    const { referencesProduits } = this.extraireReferencesEtUnites(commande);

    const tx = await this.dataSource.transaction(async (manager) => {
      const expRepo = manager.getRepository(Expedition);
      const cmdRepo = manager.getRepository(Commande);
      const prodRepo = manager.getRepository(Produit);

      const expedition = await expRepo.save(
        expRepo.create({
          commande_id: commande.id,
          etape: EtapeExpedition.DEBUT_EXPEDITION,
          statut: StatutExpedition.EN_COURS,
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

      commande.statut_commande = StatutCommande.EN_COURS_EXPEDITION;
      const commandeSauvegardee = await cmdRepo.save(commande);

      let totalUnitesTransit = 0;
      const produitsMaj: Produit[] = [];
      for (const cp of commande.produitsReserves ?? []) {
        if (cp.produit) {
          const unites = Math.max(1, cp.quantite_reservee ?? 1);
          cp.produit.unites_en_transit = (cp.produit.unites_en_transit ?? 0) + unites;
          cp.produit.statut_stock = StatutStock.EN_TRANSIT;
          produitsMaj.push(cp.produit);
          totalUnitesTransit += unites;
        }
      }
      if (produitsMaj.length > 0) await prodRepo.save(produitsMaj);

      return {
        expedition,
        commande: commandeSauvegardee,
        unites_en_transit: totalUnitesTransit,
        nombre_photos: photosChargement.length,
        horodatage_serveur: horodatageServeur,
      };
    });

    let dolibarrSynchronise = false;
    let dolibarrEnFileAttente = false;
    try {
      await this.dolibarrService.passerCommandeEnExpedition(
        commande.id,
        commande.reference_dolibarr,
        { unitesEnTransit: tx.unites_en_transit, referencesProduits },
      );
      dolibarrSynchronise = true;
    } catch (err: unknown) {
      this.dolibarrSyncQueue.enfilerPassageEnExpedition(
        {
          commandeId: commande.id,
          expeditionId: tx.expedition.id,
          dolibarrRef: commande.reference_dolibarr,
          unitesEnTransit: tx.unites_en_transit,
          referencesProduits,
        },
        err instanceof Error ? err.message : String(err),
      );
      dolibarrEnFileAttente = true;
    }

    this.eventEmitter.emit('expedition.depart.valide', {
      expeditionId: tx.expedition.id,
      commandeId: commande.id,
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
      throw new BadRequestException('Au moins une photo de livraison est obligatoire.');
    }
    if (
      typeof dto.latitude_arrivee !== 'number' ||
      typeof dto.longitude_arrivee !== 'number' ||
      Number.isNaN(dto.latitude_arrivee) ||
      Number.isNaN(dto.longitude_arrivee)
    ) {
      throw new BadRequestException("Les coordonnées GPS d'arrivée sont obligatoires.");
    }

    const commande = await this.commandeRepository.findOne({
      where: { id: dto.commande_id },
      relations: {
        expeditions: true,
        produitsReserves: { produit: true, codeQr: true },
      },
    });
    if (!commande) {
      throw new NotFoundException(`Commande "${dto.commande_id}" introuvable.`);
    }
    if (commande.statut_commande !== StatutCommande.EN_COURS_EXPEDITION) {
      throw new BadRequestException(
        `Livraison impossible : statut actuel « ${commande.statut_commande} ».`,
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
    const { referencesProduits } = this.extraireReferencesEtUnites(commande);

    const tx = await this.dataSource.transaction(async (manager) => {
      const expRepo = manager.getRepository(Expedition);
      const cmdRepo = manager.getRepository(Commande);
      const prodRepo = manager.getRepository(Produit);

      let expedition = dto.expedition_id
        ? await expRepo.findOne({ where: { id: dto.expedition_id } })
        : (commande.expeditions ?? []).find(
            (e) => e.statut === StatutExpedition.EN_COURS,
          ) ?? null;

      let totalUnites = 0;
      const produitsMaj: Produit[] = [];
      for (const cp of commande.produitsReserves ?? []) {
        const qte = Math.max(1, cp.quantite_reservee ?? 1);
        totalUnites += qte;
        if (cp.produit) {
          cp.produit.unites_en_transit = Math.max(
            0,
            (cp.produit.unites_en_transit ?? 0) - qte,
          );
          produitsMaj.push(cp.produit);
        }
      }
      if (produitsMaj.length > 0) await prodRepo.save(produitsMaj);

      const qteConstatee =
        typeof dto.quantite_livree === 'number' && dto.quantite_livree > 0
          ? dto.quantite_livree
          : totalUnites;

      if (!expedition) {
        expedition = expRepo.create({
          commande_id: commande.id,
          photos_chargement: [],
          photos_livraison: photosLivraison,
        });
      } else {
        expedition.photos_livraison = [
          ...(expedition.photos_livraison ?? []),
          ...photosLivraison,
        ];
      }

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
      commande.statut_commande = StatutCommande.DELIVREE;
      const cmdSauvegardee = await cmdRepo.save(commande);

      return {
        expedition: expSauvegardee,
        commande: cmdSauvegardee,
        quantite_livree: qteConstatee,
        quantite_brouillon_deduction: qteConstatee,
        nombre_photos_livraison: photosLivraison.length,
        horodatage_serveur: horodatageServeur,
      };
    });

    let dolibarrNotifie = false;
    let dolibarrEnFileAttente = false;
    let bonLivraisonRef = tx.expedition.bon_livraison_ref ?? null;
    let bonLivraisonUrl = tx.expedition.bon_livraison_url ?? null;

    try {
      const bl = await this.dolibarrService.marquerCommandeDelivreeEtRecupererBL(
        commande.id,
        commande.reference_dolibarr,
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
        { bon_livraison_ref: bonLivraisonRef, bon_livraison_url: bonLivraisonUrl },
      );
    } catch (err: unknown) {
      this.dolibarrSyncQueue.enfilerLivraisonEtBonLivraison(
        {
          commandeId: commande.id,
          expeditionId: tx.expedition.id,
          dolibarrRef: commande.reference_dolibarr,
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
      commandeId: commande.id,
      referenceDolibarr: commande.reference_dolibarr,
      bonLivraisonRef,
      quantiteBrouillonDeduction: tx.quantite_brouillon_deduction,
      dolibarrNotifie,
      dolibarrEnFileAttente,
    });

    return {
      ...tx,
      bon_livraison_ref: bonLivraisonRef,
      bon_livraison_url: bonLivraisonUrl,
      dolibarr_notifie: dolibarrNotifie,
      dolibarr_en_file_attente: dolibarrEnFileAttente,
    };
  }

  private async finaliserStockEtDolibarr(
    expedition: Expedition,
    commande: Commande,
    quantiteDeduite: number,
    bonLivraisonRef: string | null,
    options: {
      prochainStatutStockProduit: StatutStock;
      prochainStatutCommande: StatutCommande;
      pvArbitrage?: string;
    },
  ) {
    const { referencesProduits } = this.extraireReferencesEtUnites(commande);

    const tx = await this.dataSource.transaction(async (manager) => {
      const expRepo = manager.getRepository(Expedition);
      const cmdRepo = manager.getRepository(Commande);
      const prodRepo = manager.getRepository(Produit);
      const qrRepo = manager.getRepository(CodeQR);

      let produitsMisAJour = 0;
      let qrCodesMisAJour = 0;

      for (const cp of commande.produitsReserves ?? []) {
        const qte = Math.max(1, cp.quantite_reservee ?? 1);
        if (cp.produit) {
          cp.produit.unites_en_transit = Math.max(
            0,
            (cp.produit.unites_en_transit ?? 0) - qte,
          );
          cp.produit.statut_stock = options.prochainStatutStockProduit;
          if (commande.entrepot_destinataire_id) {
            cp.produit.entrepot_id = commande.entrepot_destinataire_id;
          }
          await prodRepo.save(cp.produit);
          produitsMisAJour += 1;
        }
        if (cp.codeQr) {
          (cp.codeQr as unknown as Record<string, unknown>).statut = 'en_stock';
          await qrRepo.save(cp.codeQr);
          qrCodesMisAJour += 1;
        }
      }

      expedition.statut = StatutExpedition.LIVRE;
      expedition.etape = EtapeExpedition.LIVRAISON;
      expedition.quantite_brouillon_deduction = 0;
      if (bonLivraisonRef) expedition.bon_livraison_ref = bonLivraisonRef;
      if (options.pvArbitrage) {
        expedition.motif_blocage = undefined;
      }
      await expRepo.save(expedition);

      commande.statut_commande = options.prochainStatutCommande;
      await cmdRepo.save(commande);

      return { produitsMisAJour, qrCodesMisAJour };
    });

    let dolibarrStockDecremente = false;
    let dolibarrEnFileAttente = false;
    try {
      await this.dolibarrService.decrementerStockDefinitif(
        commande.id,
        commande.reference_dolibarr,
        { bonLivraisonRef, quantiteDeduite, referencesProduits },
      );
      dolibarrStockDecremente = true;
    } catch (err: unknown) {
      this.dolibarrSyncQueue.enfilerDecrementStockDefinitif(
        {
          commandeId: commande.id,
          expeditionId: expedition.id,
          dolibarrRef: commande.reference_dolibarr,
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
    const expedition = await this.chargerExpeditionAvecCommande(expeditionId);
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
      expedition.commande!,
      quantiteBl,
      payload.bonLivraisonRef ?? expedition.bon_livraison_ref ?? null,
      {
        prochainStatutStockProduit: StatutStock.EN_STOCK,
        prochainStatutCommande: StatutCommande.DELIVREE,
      },
    );

    this.eventEmitter.emit('expedition.livraison.validee', {
      expeditionId: expedition.id,
      commandeId: expedition.commande!.id,
      quantiteValidee: quantiteBl,
      valideePar: superadminId,
      ...res,
    });

    return {
      expeditionId: expedition.id,
      commandeId: expedition.commande!.id,
      statutExpedition: StatutExpedition.LIVRE,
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
    const expedition = await this.chargerExpeditionAvecCommande(expeditionId);
    const commande = expedition.commande!;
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

    const { detailsUnites } = this.extraireReferencesEtUnites(commande);

    const alerte: AlerteEcartLivraisonCommande = {
      id: randomUUID(),
      type: 'ECART_LIVRAISON_COMMANDE',
      gravite: 'grave',
      couleur: 'rouge',
      statut_alerte: 'ouverte',
      expedition_id: expedition.id,
      commande_id: commande.id,
      reference_dolibarr: commande.reference_dolibarr,
      bon_commande_ref: commande.bon_commande_ref,
      bon_livraison_ref: expedition.bon_livraison_ref ?? null,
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

    // Aucun mouvement de stock automatique tant que le litige n'est pas instruit
    expedition.motif_blocage = `[ECART_LIVRAISON_COMMANDE | ${natureEcart.toUpperCase()} | Risque ${scoreRisque}/100] ${dto.motif.trim()}`;
    await this.expeditionRepository.save(expedition);
    this.alertes.set(expedition.id, alerte);

    this.eventEmitter.emit('alerte.ecart_livraison.creee', alerte);
    this.eventEmitter.emit('expedition.anomalie.declaree', alerte);

    return {
      expeditionId: expedition.id,
      commandeId: commande.id,
      alerte,
      stock_physique_modifie: false as const,
      horodatage_serveur: new Date(),
    };
  }

  /**
   * Tâche 2.10 — Arbitrage « Traiter » : régularisation avec PV d'arbitrage,
   * diminution du stock Dolibarr, solde brouillon/transit à 0, passage à `valide`
   * et clôture de l'alerte (`resolue`).
   */
  async traiterExpeditionArbitrage(
    expeditionId: string,
    dto: TraiterExpeditionDto,
    superadminId?: string,
  ) {
    const expedition = await this.chargerExpeditionAvecCommande(expeditionId);
    const commande = expedition.commande!;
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
      commande,
      quantiteDeduite,
      expedition.bon_livraison_ref ?? null,
      {
        prochainStatutStockProduit: StatutStock.EN_STOCK,
        prochainStatutCommande: StatutCommande.DELIVREE,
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
      commandeId: commande.id,
      statutExpedition: 'valide',
      pvArbitrage: dto.pv_arbitrage.trim(),
      quantiteDeduite,
      alerteResolue: Boolean(alerte),
      ...res,
    });

    return {
      expeditionId: expedition.id,
      commandeId: commande.id,
      statutExpedition: 'valide' as const,
      pvArbitrage: dto.pv_arbitrage.trim(),
      quantiteBrouillonDeduction: 0 as const,
      unitesEnTransit: 0 as const,
      alerteStatut: 'resolue' as const,
      ...res,
    };
  }

  /**
   * Tâche 2.10 — Arbitrage « Bloquer » : passage immédiat à `bloque`,
   * verrouillage des produits en litige (`verrouillerEnLitigeTransfert`),
   * et maintien de l'alerte active (`en_litige`) au registre des contentieux.
   */
  async bloquerExpeditionArbitrage(
    expeditionId: string,
    dto: BloquerExpeditionDto,
    superadminId?: string,
  ) {
    const expedition = await this.chargerExpeditionAvecCommande(expeditionId);
    const commande = expedition.commande!;
    const justification = dto.justification.trim();
    const motifComplet = dto.commentaire?.trim()
      ? `${justification} — ${dto.commentaire.trim()}`
      : justification;

    let produitsVerrouilles = 0;

    await this.dataSource.transaction(async (manager) => {
      const expRepo = manager.getRepository(Expedition);
      const prodRepo = manager.getRepository(Produit);

      for (const cp of commande.produitsReserves ?? []) {
        if (cp.produit) {
          cp.produit.verrouillerEnLitigeTransfert(motifComplet);
          await prodRepo.save(cp.produit);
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
      commandeId: commande.id,
      statutExpedition: StatutExpedition.BLOQUE,
      justification,
      produitsVerrouilles,
      alerteStatut: 'en_litige',
    });

    return {
      expeditionId: expedition.id,
      commandeId: commande.id,
      statutExpedition: StatutExpedition.BLOQUE,
      justification,
      produitsVerrouilles,
      alerteStatut: 'en_litige' as const,
    };
  }
}