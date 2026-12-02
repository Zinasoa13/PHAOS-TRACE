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
import { DolibarrService } from '../../dolibarr/dolibarr/dolibarr.service';
import { DolibarrSyncQueue } from '../../dolibarr/infrastructure/dolibarr-sync.processor';
import { CreateOrderDiscrepancyDto } from '../dto/create-order-discrepancy.dto';

export interface ResultatDepartExpedition {
  expedition: Expedition;
  commande: Commande;
  unites_en_transit: number;
  nombre_photos: number;
  horodatage_serveur: Date;
  dolibarr_synchronise: boolean;
  dolibarr_en_file_attente: boolean;
}

export interface ResultatLivraisonExpedition {
  expedition: Expedition;
  commande: Commande;
  quantite_livree: number;
  quantite_brouillon_deduction: number;
  bon_livraison_ref: string | null;
  bon_livraison_url: string | null;
  nombre_photos_livraison: number;
  horodatage_serveur: Date;
  dolibarr_notifie: boolean;
  dolibarr_en_file_attente: boolean;
}

export interface ResultatValidationExpeditionNominal {
  expeditionId: string;
  commandeId: string;
  statutExpedition: StatutExpedition;
  quantiteBrouillonDeduction: 0;
  unitesEnTransit: 0;
  produitsMisAJour: number;
  qrCodesMisAJour: number;
  dolibarrStockDecremente: boolean;
  dolibarrEnFileAttente: boolean;
}

export interface AlerteEcartLivraisonCommande {
  id: string;
  type: 'ECART_LIVRAISON_COMMANDE';
  gravite: 'grave';
  couleur: 'rouge';
  statut_instruction: 'en_attente_instruction';
  expedition_id: string;
  commande_id: string;
  reference_dolibarr: string;
  bon_commande_ref: string;
  bon_livraison_ref: string | null;
  motif: string;
  commentaire?: string;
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
    code_qr?: string | null;
  }>;
  pieces_justificatives: {
    gps_depart?: {
      latitude?: number | null;
      longitude?: number | null;
      precision?: number | null;
      date_depart?: Date | null;
    };
    gps_arrivee?: {
      latitude?: number | null;
      longitude?: number | null;
      precision?: number | null;
      date_arrivee?: Date | null;
    };
    photos_chargement: PhotoPreuveExpedition[];
    photos_livraison: PhotoPreuveExpedition[];
  };
  declare_par?: string;
  date_creation: Date;
}

export interface ResultatDeclarationAnomalieLivraison {
  expeditionId: string;
  commandeId: string;
  alerte: AlerteEcartLivraisonCommande;
  stock_physique_modifie: false;
  horodatage_serveur: Date;
}

@Injectable()
export class ExpeditionsService {
  private readonly logger = new Logger(ExpeditionsService.name);
  private readonly storageDir: string;
  private readonly alertesEcartLivraison: AlerteEcartLivraisonCommande[] = [];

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
    prefixe = 'exp-depart',
  ): Promise<string> {
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
    const ext = mimetype.includes('png') ? 'png' : 'jpg';
    const nomFichier = `${prefixe}-${Date.now()}-${randomUUID()}.${ext}`;
    const cheminPhysique = path.join(this.storageDir, nomFichier);
    await fs.promises.writeFile(cheminPhysique, buffer);
    return `/uploads/expeditions/${nomFichier}`;
  }

  async listerCommandesPretesExpedition(): Promise<Commande[]> {
    return this.commandeRepository.find({
      where: { statut_commande: StatutCommande.VALIDEE },
      relations: {
        produitsReserves: {
          produit: true,
          codeQr: true,
        },
      },
      order: { date_commande: 'DESC' },
    });
  }

  async listerCommandesEnTransit(): Promise<Commande[]> {
    return this.commandeRepository.find({
      where: { statut_commande: StatutCommande.EN_COURS_EXPEDITION },
      relations: {
        expeditions: true,
        produitsReserves: {
          produit: true,
          codeQr: true,
        },
      },
      order: { date_mise_a_jour: 'DESC' },
    });
  }

  async listerBrouillonsLivraison(): Promise<Expedition[]> {
    return this.expeditionRepository.find({
      where: { statut: StatutExpedition.LIVRE },
      relations: {
        commande: {
          produitsReserves: {
            produit: true,
            codeQr: true,
          },
        },
      },
      order: { date_livraison: 'DESC' },
    });
  }

  listerAlertesEcartLivraison(): AlerteEcartLivraisonCommande[] {
    return [...this.alertesEcartLivraison];
  }

  async declarerDepartExpedition(
    dto: DepartExpeditionDto,
    fichiers: Express.Multer.File[],
    agentId?: string,
  ): Promise<ResultatDepartExpedition> {
    if (!fichiers || fichiers.length === 0) {
      throw new BadRequestException(
        "Au moins une photo du chargement ou du bon d'enlèvement est obligatoire.",
      );
    }

    if (
      typeof dto.latitude_depart !== 'number' ||
      typeof dto.longitude_depart !== 'number' ||
      Number.isNaN(dto.latitude_depart) ||
      Number.isNaN(dto.longitude_depart)
    ) {
      throw new BadRequestException(
        'Les coordonnées GPS de départ (latitude, longitude) sont obligatoires.',
      );
    }

    const commande = await this.commandeRepository.findOne({
      where: { id: dto.commande_id },
      relations: {
        produitsReserves: {
          produit: true,
          codeQr: true,
        },
      },
    });

    if (!commande) {
      throw new NotFoundException(
        `Commande introuvable avec l'identifiant "${dto.commande_id}".`,
      );
    }

    if (commande.statut_commande !== StatutCommande.VALIDEE) {
      throw new BadRequestException(
        `Cette commande ne peut pas être expédiée : statut actuel « ${commande.statut_commande} » (attendu : validee).`,
      );
    }

    const photosChargement: PhotoPreuveExpedition[] = [];
    for (let i = 0; i < fichiers.length; i += 1) {
      const file = fichiers[i];
      const url = await this.persisterPhoto(file.buffer, file.mimetype, 'exp-depart');
      const meta = dto.photos_meta?.[i];
      photosChargement.push({
        id: meta?.id || randomUUID(),
        url,
        type_mime: file.mimetype || 'image/jpeg',
        date_capture: meta?.date_capture || new Date().toISOString(),
        legendaire:
          meta?.legendaire ||
          meta?.vue ||
          `Chargement #${i + 1}`,
      });
    }

    const horodatageServeur = new Date();
    const referencesProduits: string[] = [];

    const resultatTransaction = await this.dataSource.transaction(async (manager) => {
      const expeditionRepo = manager.getRepository(Expedition);
      const commandeRepo = manager.getRepository(Commande);
      const produitRepo = manager.getRepository(Produit);

      const expedition = expeditionRepo.create({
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
      });

      const expeditionSauvegardee = await expeditionRepo.save(expedition);

      commande.statut_commande = StatutCommande.EN_COURS_EXPEDITION;
      const commandeSauvegardee = await commandeRepo.save(commande);

      let totalUnitesTransit = 0;
      const produitsAMettreAJour: Produit[] = [];

      for (const cp of commande.produitsReserves ?? []) {
        if (cp.produit) {
          const unites = Math.max(1, cp.quantite_reservee ?? 1);
          cp.produit.unites_en_transit =
            (cp.produit.unites_en_transit ?? 0) + unites;
          cp.produit.statut_stock = StatutStock.EN_TRANSIT;
          produitsAMettreAJour.push(cp.produit);
          totalUnitesTransit += unites;

          if (cp.produit.numero_serie) {
            referencesProduits.push(cp.produit.numero_serie);
          }
        }
      }

      if (produitsAMettreAJour.length > 0) {
        await produitRepo.save(produitsAMettreAJour);
      }

      return {
        expedition: expeditionSauvegardee,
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
        {
          unitesEnTransit: resultatTransaction.unites_en_transit,
          referencesProduits,
        },
      );
      dolibarrSynchronise = true;
    } catch (err: unknown) {
      const messageErreur = err instanceof Error ? err.message : String(err);
      this.dolibarrSyncQueue.enfilerPassageEnExpedition(
        {
          commandeId: commande.id,
          expeditionId: resultatTransaction.expedition.id,
          dolibarrRef: commande.reference_dolibarr,
          unitesEnTransit: resultatTransaction.unites_en_transit,
          referencesProduits,
        },
        messageErreur,
      );
      dolibarrEnFileAttente = true;
    }

    this.logger.log(
      `[EXPÉDITION DÉMARRÉE] Expédition ${resultatTransaction.expedition.id} | Commande ${commande.reference_dolibarr} | Agent=${agentId ?? 'PHAOS'} | ${resultatTransaction.unites_en_transit} unité(s) en transit`,
    );

    this.eventEmitter.emit('expedition.depart.valide', {
      expeditionId: resultatTransaction.expedition.id,
      commandeId: commande.id,
      referenceDolibarr: commande.reference_dolibarr,
      unitesEnTransit: resultatTransaction.unites_en_transit,
      dateDepart: horodatageServeur,
      agentId,
      dolibarrSynchronise,
      dolibarrEnFileAttente,
    });

    return {
      ...resultatTransaction,
      dolibarr_synchronise: dolibarrSynchronise,
      dolibarr_en_file_attente: dolibarrEnFileAttente,
    };
  }

  async declarerLivraisonExpedition(
    dto: LivraisonExpeditionDto,
    fichiers: Express.Multer.File[],
    agentId?: string,
  ): Promise<ResultatLivraisonExpedition> {
    if (!fichiers || fichiers.length === 0) {
      throw new BadRequestException(
        'Au moins une photo de déchargement ou du récépissé de remise est obligatoire.',
      );
    }

    if (
      typeof dto.latitude_arrivee !== 'number' ||
      typeof dto.longitude_arrivee !== 'number' ||
      Number.isNaN(dto.latitude_arrivee) ||
      Number.isNaN(dto.longitude_arrivee)
    ) {
      throw new BadRequestException(
        "Les coordonnées GPS d'arrivée (latitude, longitude) sont obligatoires.",
      );
    }

    const commande = await this.commandeRepository.findOne({
      where: { id: dto.commande_id },
      relations: {
        expeditions: true,
        produitsReserves: {
          produit: true,
          codeQr: true,
        },
      },
    });

    if (!commande) {
      throw new NotFoundException(
        `Commande introuvable avec l'identifiant "${dto.commande_id}".`,
      );
    }

    if (commande.statut_commande !== StatutCommande.EN_COURS_EXPEDITION) {
      throw new BadRequestException(
        `La livraison ne peut pas être déclarée : statut actuel de la commande « ${commande.statut_commande} » (attendu : en_cours_expedition).`,
      );
    }

    const photosLivraison: PhotoPreuveExpedition[] = [];
    for (let i = 0; i < fichiers.length; i += 1) {
      const file = fichiers[i];
      const url = await this.persisterPhoto(file.buffer, file.mimetype, 'exp-livraison');
      const meta = dto.photos_meta?.[i];
      photosLivraison.push({
        id: meta?.id || randomUUID(),
        url,
        type_mime: file.mimetype || 'image/jpeg',
        date_capture: meta?.date_capture || new Date().toISOString(),
        legendaire:
          meta?.legendaire ||
          meta?.vue ||
          `Livraison / Récépissé #${i + 1}`,
      });
    }

    const horodatageServeur = new Date();
    const referencesProduits: string[] = [];

    const resultatTransaction = await this.dataSource.transaction(async (manager) => {
      const expeditionRepo = manager.getRepository(Expedition);
      const commandeRepo = manager.getRepository(Commande);
      const produitRepo = manager.getRepository(Produit);

      let expedition = dto.expedition_id
        ? await expeditionRepo.findOne({ where: { id: dto.expedition_id } })
        : (commande.expeditions ?? []).find(
            (e) => e.statut === StatutExpedition.EN_COURS,
          ) ?? null;

      let totalUnitesCalculees = 0;
      const produitsAMettreAJour: Produit[] = [];

      for (const cp of commande.produitsReserves ?? []) {
        const qte = Math.max(1, cp.quantite_reservee ?? 1);
        totalUnitesCalculees += qte;

        if (cp.produit) {
          cp.produit.unites_en_transit = Math.max(
            0,
            (cp.produit.unites_en_transit ?? 0) - qte,
          );
          produitsAMettreAJour.push(cp.produit);

          if (cp.produit.numero_serie) {
            referencesProduits.push(cp.produit.numero_serie);
          }
        }
      }

      if (produitsAMettreAJour.length > 0) {
        await produitRepo.save(produitsAMettreAJour);
      }

      const quantiteConstatee =
        typeof dto.quantite_livree === 'number' && dto.quantite_livree > 0
          ? dto.quantite_livree
          : totalUnitesCalculees;

      if (!expedition) {
        expedition = expeditionRepo.create({
          commande_id: commande.id,
          etape: EtapeExpedition.LIVRAISON,
          statut: StatutExpedition.LIVRE,
          quantite_livree: quantiteConstatee,
          quantite_brouillon_deduction: quantiteConstatee,
          photos_chargement: [],
          photos_livraison: photosLivraison,
          latitude_arrivee: dto.latitude_arrivee,
          longitude_arrivee: dto.longitude_arrivee,
          precision_gps_arrivee: dto.precision_gps_arrivee,
          date_arrivee: horodatageServeur,
          date_livraison: horodatageServeur,
        });
      } else {
        expedition.etape = EtapeExpedition.LIVRAISON;
        expedition.statut = StatutExpedition.LIVRE;
        expedition.quantite_livree = quantiteConstatee;
        expedition.quantite_brouillon_deduction = quantiteConstatee;
        expedition.photos_livraison = [
          ...(expedition.photos_livraison ?? []),
          ...photosLivraison,
        ];
        expedition.latitude_arrivee = dto.latitude_arrivee;
        expedition.longitude_arrivee = dto.longitude_arrivee;
        expedition.precision_gps_arrivee = dto.precision_gps_arrivee;
        expedition.date_arrivee = horodatageServeur;
        expedition.date_livraison = horodatageServeur;
      }

      const expeditionSauvegardee = await expeditionRepo.save(expedition);

      commande.statut_commande = StatutCommande.DELIVREE;
      const commandeSauvegardee = await commandeRepo.save(commande);

      return {
        expedition: expeditionSauvegardee,
        commande: commandeSauvegardee,
        quantite_livree: quantiteConstatee,
        quantite_brouillon_deduction: quantiteConstatee,
        nombre_photos_livraison: photosLivraison.length,
        horodatage_serveur: horodatageServeur,
      };
    });

    let dolibarrNotifie = false;
    let dolibarrEnFileAttente = false;
    let bonLivraisonRef: string | null =
      resultatTransaction.expedition.bon_livraison_ref ?? null;
    let bonLivraisonUrl: string | null =
      resultatTransaction.expedition.bon_livraison_url ?? null;

    try {
      const blResultat =
        await this.dolibarrService.marquerCommandeDelivreeEtRecupererBL(
          commande.id,
          commande.reference_dolibarr,
          {
            quantiteLivree: resultatTransaction.quantite_brouillon_deduction,
            referenceRecepisse: dto.reference_recepisse,
            nomReceptionnaire: dto.nom_receptionnaire,
          },
        );
      dolibarrNotifie = true;
      bonLivraisonRef = blResultat.bonLivraisonRef;
      bonLivraisonUrl = blResultat.bonLivraisonUrl ?? null;

      await this.expeditionRepository.update(
        { id: resultatTransaction.expedition.id },
        {
          bon_livraison_ref: bonLivraisonRef,
          bon_livraison_url: bonLivraisonUrl,
        },
      );
      resultatTransaction.expedition.bon_livraison_ref = bonLivraisonRef;
      resultatTransaction.expedition.bon_livraison_url = bonLivraisonUrl;
    } catch (err: unknown) {
      const messageErreur = err instanceof Error ? err.message : String(err);
      this.dolibarrSyncQueue.enfilerLivraisonEtBonLivraison(
        {
          commandeId: commande.id,
          expeditionId: resultatTransaction.expedition.id,
          dolibarrRef: commande.reference_dolibarr,
          quantiteLivree: resultatTransaction.quantite_brouillon_deduction,
          referenceRecepisse: dto.reference_recepisse,
          nomReceptionnaire: dto.nom_receptionnaire,
          referencesProduits,
        },
        messageErreur,
      );
      dolibarrEnFileAttente = true;
    }

    this.logger.log(
      `[LIVRAISON BROUILLON CRÉÉ] Expédition ${resultatTransaction.expedition.id} | Commande ${commande.reference_dolibarr} | BL=${bonLivraisonRef ?? 'EN_ATTENTE'} | Brouillon déduction=${resultatTransaction.quantite_brouillon_deduction}`,
    );

    this.eventEmitter.emit('expedition.livraison.brouillon_cree', {
      expeditionId: resultatTransaction.expedition.id,
      commandeId: commande.id,
      referenceDolibarr: commande.reference_dolibarr,
      bonCommandeRef: commande.bon_commande_ref,
      bonLivraisonRef,
      bonLivraisonUrl,
      quantiteLivree: resultatTransaction.quantite_livree,
      quantiteBrouillonDeduction:
        resultatTransaction.quantite_brouillon_deduction,
      dateLivraison: horodatageServeur,
      dolibarrNotifie,
      dolibarrEnFileAttente,
    });

    return {
      ...resultatTransaction,
      bon_livraison_ref: bonLivraisonRef,
      bon_livraison_url: bonLivraisonUrl,
      dolibarr_notifie: dolibarrNotifie,
      dolibarr_en_file_attente: dolibarrEnFileAttente,
    };
  }

  async validerExpeditionNominal(
    expeditionId: string,
    payload: {
      quantiteBlDolibarr?: number;
      bonLivraisonRef?: string | null;
    },
    superadminId?: string,
  ): Promise<ResultatValidationExpeditionNominal> {
    const expedition = await this.expeditionRepository.findOne({
      where: { id: expeditionId },
      relations: {
        commande: {
          produitsReserves: {
            produit: true,
            codeQr: true,
          },
        },
      },
    });

    if (!expedition || !expedition.commande) {
      throw new NotFoundException(
        `Expédition introuvable avec l'identifiant "${expeditionId}".`,
      );
    }

    const brouillon = Number(expedition.quantite_brouillon_deduction ?? 0);
    const quantiteBl =
      typeof payload.quantiteBlDolibarr === 'number'
        ? payload.quantiteBlDolibarr
        : Number(expedition.quantite_livree ?? brouillon);

    if (brouillon <= 0 || quantiteBl !== brouillon) {
      throw new BadRequestException(
        `Validation nominale refusée : anomalie détectée entre la quantité BL Dolibarr (${quantiteBl}) et le brouillon PHAOS (${brouillon}).`,
      );
    }

    const commande = expedition.commande;
    const referencesProduits: string[] = [];

    const txResult = await this.dataSource.transaction(async (manager) => {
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
          cp.produit.statut_stock = StatutStock.EN_STOCK;
          if (commande.entrepot_destinataire_id) {
            cp.produit.entrepot_id = commande.entrepot_destinataire_id;
          }
          await prodRepo.save(cp.produit);
          produitsMisAJour += 1;

          if (cp.produit.numero_serie) {
            referencesProduits.push(cp.produit.numero_serie);
          }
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
      if (payload.bonLivraisonRef) {
        expedition.bon_livraison_ref = payload.bonLivraisonRef;
      }
      await expRepo.save(expedition);

      commande.statut_commande = StatutCommande.DELIVREE;
      await cmdRepo.save(commande);

      return {
        produitsMisAJour,
        qrCodesMisAJour,
      };
    });

    let dolibarrStockDecremente = false;
    let dolibarrEnFileAttente = false;

    try {
      await this.dolibarrService.decrementerStockDefinitif(
        commande.id,
        commande.reference_dolibarr,
        {
          bonLivraisonRef:
            payload.bonLivraisonRef ?? expedition.bon_livraison_ref ?? null,
          quantiteDeduite: quantiteBl,
          referencesProduits,
        },
      );
      dolibarrStockDecremente = true;
    } catch (err: unknown) {
      const messageErreur = err instanceof Error ? err.message : String(err);
      this.dolibarrSyncQueue.enfilerDecrementStockDefinitif(
        {
          commandeId: commande.id,
          expeditionId: expedition.id,
          dolibarrRef: commande.reference_dolibarr,
          bonLivraisonRef:
            payload.bonLivraisonRef ?? expedition.bon_livraison_ref ?? null,
          quantiteDeduite: quantiteBl,
          referencesProduits,
        },
        messageErreur,
      );
      dolibarrEnFileAttente = true;
    }

    this.logger.log(
      `[EXPÉDITION VALIDÉE NOMINALEMENT] Expédition ${expedition.id} | Commande ${commande.reference_dolibarr} | Superadmin=${superadminId ?? 'N/A'} | Qté validée=${quantiteBl} | Brouillon=0 | Transit=0`,
    );

    this.eventEmitter.emit('expedition.livraison.validee', {
      expeditionId: expedition.id,
      commandeId: commande.id,
      referenceDolibarr: commande.reference_dolibarr,
      bonLivraisonRef: expedition.bon_livraison_ref ?? null,
      quantiteValidee: quantiteBl,
      quantiteBrouillonDeduction: 0,
      unitesEnTransit: 0,
      dolibarrStockDecremente,
      dolibarrEnFileAttente,
      valideePar: superadminId,
      dateValidation: new Date(),
    });

    return {
      expeditionId: expedition.id,
      commandeId: commande.id,
      statutExpedition: StatutExpedition.LIVRE,
      quantiteBrouillonDeduction: 0,
      unitesEnTransit: 0,
      produitsMisAJour: txResult.produitsMisAJour,
      qrCodesMisAJour: txResult.qrCodesMisAJour,
      dolibarrStockDecremente,
      dolibarrEnFileAttente,
    };
  }

  /**
   * Tâche 2.9 — Déclaration d'une anomalie d'écart de livraison par le Superadmin :
   * - Calcule l'écart (manquant vs excédentaire) entre quantité constatée et référence brouillon/BL
   * - Évalue le niveau de sévérité et le score de risque
   * - N'applique aucun mouvement de stock automatique tant que le litige n'est pas instruit
   * - Persiste l'alerte `ECART_LIVRAISON_COMMANDE` (gravité grave, couleur rouge) et notifie le Superadmin
   */
  async declarerAnomalieLivraison(
    expeditionId: string,
    dto: CreateOrderDiscrepancyDto,
    superadminId?: string,
  ): Promise<ResultatDeclarationAnomalieLivraison> {
    const expedition = await this.expeditionRepository.findOne({
      where: { id: expeditionId },
      relations: {
        commande: {
          produitsReserves: {
            produit: true,
            codeQr: true,
          },
        },
      },
    });

    if (!expedition || !expedition.commande) {
      throw new NotFoundException(
        `Expédition introuvable avec l'identifiant "${expeditionId}".`,
      );
    }

    const referenceQuantite = Number(
      expedition.quantite_brouillon_deduction ||
        expedition.quantite_livree ||
        0,
    );
    const quantiteConstatee = Number(dto.quantite_constatee ?? 0);
    const ecartSigne = quantiteConstatee - referenceQuantite;
    const ecartAbsolu = Math.abs(ecartSigne);

    const natureEcart: 'manquant' | 'excedentaire' | 'conforme' =
      ecartSigne < 0
        ? 'manquant'
        : ecartSigne > 0
          ? 'excedentaire'
          : 'conforme';

    const ratioEcart =
      referenceQuantite > 0 ? ecartAbsolu / referenceQuantite : 1;
    const scoreRisque = Math.min(
      100,
      Math.max(25, Math.round(40 + ratioEcart * 50 + Math.min(10, ecartAbsolu * 2))),
    );
    const niveauSeverite: 'CRITIQUE' | 'ELEVE' | 'MOYEN' =
      scoreRisque >= 75 || natureEcart === 'manquant'
        ? 'CRITIQUE'
        : scoreRisque >= 50
          ? 'ELEVE'
          : 'MOYEN';

    const horodatageServeur = new Date();
    const detailsUnites = (expedition.commande.produitsReserves ?? []).map(
      (cp) => ({
        produit_id: cp.produit?.id,
        numero_serie: cp.produit?.numero_serie,
        modele: cp.produit?.modele,
        quantite_reservee: cp.quantite_reservee ?? 1,
        code_qr: cp.codeQr
          ? ((cp.codeQr as unknown as Record<string, unknown>).code as
              | string
              | undefined) ?? null
          : null,
      }),
    );

    const alerte: AlerteEcartLivraisonCommande = {
      id: randomUUID(),
      type: 'ECART_LIVRAISON_COMMANDE',
      gravite: 'grave',
      couleur: 'rouge',
      statut_instruction: 'en_attente_instruction',
      expedition_id: expedition.id,
      commande_id: expedition.commande.id,
      reference_dolibarr: expedition.commande.reference_dolibarr,
      bon_commande_ref: expedition.commande.bon_commande_ref,
      bon_livraison_ref: expedition.bon_livraison_ref ?? null,
      motif: dto.motif.trim(),
      commentaire: dto.commentaire?.trim() || undefined,
      quantite_reference_brouillon: referenceQuantite,
      quantite_constatee: quantiteConstatee,
      ecart_absolu: ecartAbsolu,
      ecart_signe: ecartSigne,
      nature_ecart: natureEcart,
      score_risque: scoreRisque,
      niveau_severite: niveauSeverite,
      details_unites: detailsUnites,
      pieces_justificatives: {
        gps_depart: {
          latitude: expedition.latitude_depart ?? null,
          longitude: expedition.longitude_depart ?? null,
          precision: expedition.precision_gps_depart ?? null,
          date_depart: expedition.date_depart ?? null,
        },
        gps_arrivee: {
          latitude: expedition.latitude_arrivee ?? null,
          longitude: expedition.longitude_arrivee ?? null,
          precision: expedition.precision_gps_arrivee ?? null,
          date_arrivee: expedition.date_arrivee ?? null,
        },
        photos_chargement: expedition.photos_chargement ?? [],
        photos_livraison: expedition.photos_livraison ?? [],
      },
      declare_par: superadminId,
      date_creation: horodatageServeur,
    };

    // Aucun mouvement de stock automatique n'est appliqué tant que le litige n'est pas instruit.
    expedition.motif_blocage = `[ECART_LIVRAISON_COMMANDE | ${natureEcart.toUpperCase()} | Risque ${scoreRisque}/100] ${dto.motif.trim()}`;
    await this.expeditionRepository.save(expedition);

    this.alertesEcartLivraison.unshift(alerte);
    if (this.alertesEcartLivraison.length > 200) {
      this.alertesEcartLivraison.length = 200;
    }

    this.logger.warn(
      `[ALERTE ECART_LIVRAISON_COMMANDE] Expédition ${expedition.id} | Commande ${expedition.commande.reference_dolibarr} | Nature=${natureEcart} | Écart=${ecartSigne} | Risque=${scoreRisque}/100 | Gravité=grave (rouge)`,
    );

    this.eventEmitter.emit('alerte.ecart_livraison.creee', alerte);
    this.eventEmitter.emit('expedition.anomalie.declaree', alerte);

    return {
      expeditionId: expedition.id,
      commandeId: expedition.commande.id,
      alerte,
      stock_physique_modifie: false,
      horodatage_serveur: horodatageServeur,
    };
  }
}