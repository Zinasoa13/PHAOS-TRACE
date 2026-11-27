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

import { Entrepot } from '../entities/entrepot.entity';
import {
  ControleInventaire,
  ScoreRisqueControle,
  StatutControleInventaire,
} from '../entities/controle-inventaire.entity';
import {
  PiecePreuve,
  TypeSourcePiecePreuve,
} from '../entities/piece-preuve.entity';
import { Produit } from '../../products/entities/produit.entity';
import { CreateReceptionInventaireDto } from '../dto/create-reception-inventaire.dto';
import { ControleInventaireService } from '../controle-inventaire/controle-inventaire.service';
import { ResolveAnomalieInventaireDto } from '../dto/resolve-anomalie-inventaire.dto';
import { Alerte } from '../../alertes/entities/alerte.entity';
import {
  AlerteAnomalie,
  StatutAlerte as StatutAlerteAnomalie,
} from '../../qr/entities/alerte-anomalie.entity';

export interface FichierPreuveEnregistre {
  nomFichier: string;
  cheminPhysique: string;
  url: string;
  mimetype: string;
}

export interface FiltreControles {
  score_risque?: string;
  statut?: string;
}

@Injectable()
export class InventaireService {
  private readonly logger = new Logger(InventaireService.name);
  private readonly storageDir: string;

  constructor(
    @InjectRepository(Entrepot)
    private readonly entrepotRepository: Repository<Entrepot>,

    @InjectRepository(ControleInventaire)
    private readonly controleRepository: Repository<ControleInventaire>,

    @InjectRepository(PiecePreuve)
    private readonly piecePreuveRepository: Repository<PiecePreuve>,

    @InjectRepository(Produit)
    private readonly produitRepository: Repository<Produit>,

    @InjectRepository(Alerte)
    private readonly alerteRepository: Repository<Alerte>,

    @InjectRepository(AlerteAnomalie)
    private readonly alerteAnomalieRepository: Repository<AlerteAnomalie>,

    private readonly dataSource: DataSource,
    private readonly eventEmitter: EventEmitter2,
    private readonly controleInventaireService: ControleInventaireService,
  ) {
    const configuredPath =
      process.env.INVENTAIRE_STORAGE_PATH || 'uploads/preuves';
    this.storageDir = path.resolve(process.cwd(), configuredPath);
  }

  /**
   * Récupère la liste de tous les entrepôts configurés.
   */
  async listerEntrepots(): Promise<Entrepot[]> {
    return this.entrepotRepository.find({
      order: { nom: 'ASC' },
    });
  }

  /**
   * Recherche un contrôle d'inventaire avec ses pièces de preuve, son entrepôt et ses produits.
   */
  async obtenirControle(id: string): Promise<ControleInventaire> {
    const controle = await this.controleRepository.findOne({
      where: { id },
      relations: {
        entrepot: true,
        piecesPreuve: true,
        produits: true,
      },
    });

    if (!controle) {
      throw new NotFoundException(
        `Contrôle d'inventaire introuvable avec l'identifiant "${id}".`,
      );
    }

    return controle;
  }

  /**
   * Liste les contrôles d'inventaire avec filtres (ex: risque orange / rouge pour Superadmin).
   */
  async listerControles(filtre?: FiltreControles): Promise<ControleInventaire[]> {
    const qb = this.controleRepository
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.entrepot', 'entrepot')
      .leftJoinAndSelect('c.piecesPreuve', 'piecesPreuve')
      .leftJoinAndSelect('c.produits', 'produits')
      .orderBy('c.date_creation', 'DESC');

    if (filtre?.score_risque) {
      qb.andWhere('c.score_risque = :score', { score: filtre.score_risque });
    } else {
      // Par défaut pour l'interface des anomalies : scores Orange et Rouge
      qb.andWhere('c.score_risque IN (:...scores)', {
        scores: [ScoreRisqueControle.ORANGE, ScoreRisqueControle.ROUGE],
      });
    }

    if (filtre?.statut) {
      qb.andWhere('c.statut = :statut', { statut: filtre.statut });
    }

    return qb.getMany();
  }

  /**
   * Tâche 5.5 — Résolution d'une anomalie d'inventaire par le Superadmin.
   * Consigne la décision, le compte-rendu, l'identité du Superadmin et la date de clôture.
   * Met à jour le statut du contrôle en `resolu` et clôture l'alerte associée.
   */
  async resoudreAnomalie(
    id: string,
    dto: ResolveAnomalieInventaireDto,
    resoluPar: string,
  ): Promise<ControleInventaire> {
    const controle = await this.obtenirControle(id);

    const dateCloture = new Date();
    controle.statut = StatutControleInventaire.RESOLU;
    controle.decision_resolution = dto.decision;
    controle.commentaire_resolution = dto.commentaire.trim();
    controle.resolu_par = resoluPar;
    controle.date_resolution = dateCloture;

    const controleSauvegarde = await this.controleRepository.save(controle);

    // Clôture des alertes associées dans la table `alertes`
    try {
      const alertes = await this.alerteRepository.find({
        where: { controle_inventaire_id: id },
      });
      for (const al of alertes) {
        al.statut = 'resolue';
        al.date_resolution = dateCloture;
        await this.alerteRepository.save(al);
      }
    } catch (err) {
      this.logger.warn(
        `Erreur lors de la clôture des alertes d'inventaire : ${err}`,
      );
    }

    // Clôture miroir dans `alertes_anomalies`
    try {
      const anomalie = await this.alerteAnomalieRepository.findOne({
        where: { type_anomalie: In(['ECART_GEOGRAPHIQUE_CRITIQUE', 'ECART_GEOGRAPHIQUE_MINEUR']) },
      });
      if (anomalie && anomalie.metadata?.controle_inventaire_id === id) {
        anomalie.statut = StatutAlerteAnomalie.RESOLUE;
        anomalie.date_resolution = dateCloture;
        await this.alerteAnomalieRepository.save(anomalie);
      }
    } catch {}

    this.logger.log(
      `Anomalie d'inventaire [${id}] clôturée par ${resoluPar} | Décision: ${dto.decision}`,
    );

    this.eventEmitter.emit('inventory.anomalie.resolved', {
      controleId: id,
      decision: dto.decision,
      resoluPar,
      dateResolution: dateCloture,
    });

    return controleSauvegarde;
  }

  /**
   * Alias de resoudreAnomalie pour conformité avec l'énoncé de la tâche 5.5.
   */
  async marquerCommeTraite(
    id: string,
    dto: ResolveAnomalieInventaireDto,
    resoluPar: string,
  ): Promise<ControleInventaire> {
    return this.resoudreAnomalie(id, dto, resoluPar);
  }

  /**
   * Sauvegarde un fichier photo sur le disque local sécurisé et retourne ses métadonnées.
   */
  private async persisterFichier(
    file: Express.Multer.File,
  ): Promise<FichierPreuveEnregistre> {
    await fs.promises.mkdir(this.storageDir, { recursive: true });

    const extension = path.extname(file.originalname) || '.jpg';
    const nomUnique = `preuve_${Date.now()}_${randomUUID()}${extension}`;
    const cheminPhysique = path.join(this.storageDir, nomUnique);

    await fs.promises.writeFile(cheminPhysique, file.buffer);

    const baseUrl =
      process.env.APP_URL ||
      process.env.PUBLIC_BASE_URL ||
      'http://localhost:3000';
    const url = `${baseUrl.replace(/\/+$/, '')}/uploads/preuves/${nomUnique}`;

    return {
      nomFichier: nomUnique,
      cheminPhysique,
      url,
      mimetype: file.mimetype || 'image/jpeg',
    };
  }

  /**
   * Traite la réception d'inventaire mobile (Tâche 5.3 & 5.4).
   */
  async traiterReception(
    dto: CreateReceptionInventaireDto,
    files: Express.Multer.File[],
  ): Promise<ControleInventaire> {
    if (!files || files.length === 0) {
      throw new BadRequestException(
        'Au moins une photographie justificative des équipements est obligatoire.',
      );
    }

    // 1. Contrôle de l'entrepôt
    const entrepot = await this.entrepotRepository.findOne({
      where: { id: dto.entrepot_id },
    });

    if (!entrepot) {
      throw new NotFoundException(
        `L'entrepôt récepteur avec l'identifiant "${dto.entrepot_id}" n'existe pas.`,
      );
    }

    // 2. Sauvegarde des clichés sur le stockage d'objets / disque
    const fichiersSauvegardes: FichierPreuveEnregistre[] = [];
    for (const file of files) {
      const fichierEnregistre = await this.persisterFichier(file);
      fichiersSauvegardes.push(fichierEnregistre);
    }

    // Recherche d'éventuels produits associés
    let produitsAssocies: Produit[] = [];
    if (dto.produit_ids && dto.produit_ids.length > 0) {
      produitsAssocies = await this.produitRepository.find({
        where: { id: In(dto.produit_ids) },
      });
    } else if (dto.numeros_serie && dto.numeros_serie.length > 0) {
      produitsAssocies = await this.produitRepository.find({
        where: { numero_serie: In(dto.numeros_serie) },
      });
    }

    // 3. Transaction TypeORM ACID
    const controleEnregistre = await this.dataSource.transaction(
      async (manager) => {
        // A. Création du contrôle d'inventaire avec horodatage serveur certifié
        const nouveauControle = manager.create(ControleInventaire, {
          type_controle: dto.type_controle || 'reception',
          lieu_entrepot:
            entrepot.libelle_lieu || entrepot.nom || 'Entrepôt récepteur',
          nom_responsable: dto.nom_responsable.trim(),
          contact_responsable: dto.contact_responsable?.trim() || undefined,
          latitude: dto.latitude,
          longitude: dto.longitude,
          score_risque: ScoreRisqueControle.VERT,
          statut: StatutControleInventaire.SOUMIS,
          entrepot_id: entrepot.id,
          entrepot,
          produits: produitsAssocies,
          date_creation: new Date(),
        });

        const controle = await manager.save(
          ControleInventaire,
          nouveauControle,
        );

        // B. Création et insertion des pièces de preuve
        const piecesPreuve: PiecePreuve[] = [];
        for (const fichier of fichiersSauvegardes) {
          const piece = manager.create(PiecePreuve, {
            type_source: TypeSourcePiecePreuve.INVENTAIRE,
            url_fichier: fichier.url,
            type_mime: fichier.mimetype,
            controle_inventaire_id: controle.id,
            controleInventaire: controle,
            source_type: 'controles_inventaire',
            source_id: controle.id,
            date_capture: new Date(),
          });
          piecesPreuve.push(piece);
        }

        await manager.save(PiecePreuve, piecesPreuve);
        controle.piecesPreuve = piecesPreuve;

        return controle;
      },
    );

    // 4. Évaluation automatique du risque, mise à jour du statut et création d'alerte si orange/rouge (Tâche 5.4)
    const controleEvalue =
      await this.controleInventaireService.evaluerEtMettreAJourControle(
        controleEnregistre.id,
      );

    this.logger.log(
      `Réception d'inventaire enregistrée : Contrôle "${controleEvalue.id}" | Entrepôt "${entrepot.nom}" | Score "${controleEvalue.score_risque}" | Statut "${controleEvalue.statut}" | ${fichiersSauvegardes.length} photo(s)`,
    );

    // 5. Émission de l'événement interne pour les autres traitements / notifications
    this.eventEmitter.emit('inventory.reception.submitted', {
      controleId: controleEvalue.id,
      controle: controleEvalue,
      entrepot,
      nombrePhotos: fichiersSauvegardes.length,
      dateReception: controleEvalue.date_creation,
    });

    return controleEvalue;
  }
}
