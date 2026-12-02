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

@Injectable()
export class ExpeditionsService {
  private readonly logger = new Logger(ExpeditionsService.name);
  private readonly storageDir: string;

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

  /**
   * Tâches 2.6 & 2.7 — Déclare la livraison d'une commande en transit :
   * - Enregistre `quantite_brouillon_deduction` sans décrémenter définitivement le stock
   *   physique disponible des entrepôts avant validation Superadmin
   * - Appelle Dolibarr pour passer la commande au statut 3 (Délivrée) et récupérer le BL
   * - Rattache le Bon de livraison (BL) à `Expedition`
   * - Émet `expedition.livraison.brouillon_cree` pour notifier le portail Web Superadmin
   */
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

  /**
   * Tâche 2.8 — Validation nominale d'une expédition / livraison par le Superadmin :
   * - Contrôle l'égalité stricte (0 anomalie) entre quantité BL Dolibarr et brouillon PHAOS
   * - Dans une transaction atomique : clôture l'expédition en statut `livre`, solde le brouillon
   *   et le transit à 0, met à jour les produits et QR codes associés à `en_stock`
   * - Déclenche l'appel API Dolibarr pour diminuer définitivement le stock
   */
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
}