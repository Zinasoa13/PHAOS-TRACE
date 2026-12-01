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
  ): Promise<string> {
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
    const ext = mimetype.includes('png') ? 'png' : 'jpg';
    const nomFichier = `exp-depart-${Date.now()}-${randomUUID()}.${ext}`;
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
      const url = await this.persisterPhoto(file.buffer, file.mimetype);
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

    // Tâche 2.5 — Synchronisation Dolibarr (statut commande 2 + stock transit) avec file de secours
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
          dolibarrRef: commande.reference_dolibarr,
          unitesEnTransit: resultatTransaction.unites_en_transit,
          referencesProduits,
        },
        messageErreur,
      );
      dolibarrEnFileAttente = true;
    }

    this.logger.log(
      `[EXPÉDITION DÉMARRÉE] Expédition ${resultatTransaction.expedition.id} | Commande ${commande.reference_dolibarr} | Agent=${agentId ?? 'PHAOS'} | ${resultatTransaction.unites_en_transit} unité(s) en transit | DolibarrSync=${dolibarrSynchronise} | File=${dolibarrEnFileAttente}`,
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
}