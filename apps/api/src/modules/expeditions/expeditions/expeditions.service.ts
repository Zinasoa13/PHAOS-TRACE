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

export interface ResultatDepartExpedition {
  expedition: Expedition;
  commande: Commande;
  unites_en_transit: number;
  nombre_photos: number;
  horodatage_serveur: Date;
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

  /**
   * Liste les commandes validées prêtes pour le début d'expédition par l'Agent terrain PHAOS.
   */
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

  /**
   * Tâche 2.4 — Enregistre le début d'expédition d'une commande validée :
   * - Vérifie la présence d'au moins une photo du chargement / bon d'enlèvement
   * - Valide la commande et les produits/QR réservés
   * - Certifie l'horodatage serveur et les coordonnées GPS de départ
   * - Crée l'entité Expedition (etape: debut_expedition, statut: en_cours)
   * - Passe la commande à EN_COURS_EXPEDITION (statut 2) et les produits en transit
   * - Émet `expedition.depart.valide` pour déclencher la synchronisation Dolibarr
   */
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

    // Persistance des photos sur disque avant la transaction DB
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

    const resultat = await this.dataSource.transaction(async (manager) => {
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

    this.logger.log(
      `[EXPÉDITION DÉMARRÉE] Expédition ${resultat.expedition.id} | Commande ${commande.reference_dolibarr} | Agent=${agentId ?? 'PHAOS'} | ${resultat.unites_en_transit} unité(s) en transit | GPS=(${dto.latitude_depart}, ${dto.longitude_depart})`,
    );

    this.eventEmitter.emit('expedition.depart.valide', {
      expeditionId: resultat.expedition.id,
      commandeId: commande.id,
      referenceDolibarr: commande.reference_dolibarr,
      unitesEnTransit: resultat.unites_en_transit,
      dateDepart: horodatageServeur,
      agentId,
    });

    return resultat;
  }
}
