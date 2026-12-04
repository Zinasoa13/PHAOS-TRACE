import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { User } from '../identity/users/entities/user.entity';
import { Produit, StatutStock } from '../products/entities/produit.entity';
import { verifierAccesProduit } from '../products/product-access';
import { CodeQR, StatutCodeQr } from '../qr/entities/code-qr.entity';
import { PiecePreuve, TypeSourcePiecePreuve } from '../inventaire/entities/piece-preuve.entity';
import { Projet } from '../projets/entities/projet.entity';
import { Beneficiaire, StatutAchatMenage } from '../beneficiaires/entities/beneficiaire.entity';
import { Entrepot } from '../entrepots/entities/entrepot.entity';
import { CanalDistribution, Distribution, StatutPaiementDistribution } from './entities/distribution.entity/distribution.entity';
import { CreateDistributionDto } from './dto/create-distribution.dto';

interface FichierDistributionStocke {
  nom: string;
  chemin: string;
  url: string;
  typeMime: string;
}

@Injectable()
export class DistributionsService {
  private readonly logger = new Logger(DistributionsService.name);
  private readonly repertoireStockage = path.resolve(
    process.cwd(),
    process.env.INVENTAIRE_STORAGE_PATH || 'uploads/preuves',
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Liste les distributions enregistrées (vue Import / Export > Distribution).
   * Filtres optionnels par canal et par région.
   */
  async lister(filtres?: {
    canal?: CanalDistribution;
    region?: string;
    limite?: number;
  }): Promise<Distribution[]> {
    const qb = this.dataSource
      .getRepository(Distribution)
      .createQueryBuilder('distribution')
      .leftJoinAndSelect('distribution.produit', 'produit')
      .leftJoinAndSelect('distribution.piecesPreuve', 'preuve')
      .orderBy('distribution.date_distribution', 'DESC')
      .take(filtres?.limite ?? 500);

    if (filtres?.canal) {
      qb.andWhere('distribution.canal = :canal', { canal: filtres.canal });
    }
    if (filtres?.region) {
      qb.andWhere('distribution.region ILIKE :region', {
        region: `%${filtres.region}%`,
      });
    }

    return qb.getMany();
  }

  async creer(
    dto: CreateDistributionDto,
    fichiers: Express.Multer.File[],
    utilisateur: User,
  ): Promise<Distribution> {
    const fichiersValides = (fichiers || []).filter(
      (fichier) => Buffer.isBuffer(fichier.buffer) && fichier.buffer.length > 0,
    );
    if (fichiersValides.length === 0) {
      throw new BadRequestException('Au moins une photo justificative valide est obligatoire.');
    }

    if (!dto.produit_id && !dto.code_qr && !dto.numero_serie) {
      throw new BadRequestException('Fournissez produit_id, code_qr ou numero_serie.');
    }

    const fichiersStockes: FichierDistributionStocke[] = [];
    try {
      for (const fichier of fichiersValides) {
        fichiersStockes.push(await this.persisterFichier(fichier));
      }

      const distributionEnregistree = await this.dataSource.transaction(async (manager) => {
        const produits = manager.getRepository(Produit);
        const codesQr = manager.getRepository(CodeQR);
        let produitId = dto.produit_id;
        let qrIdFourni: string | undefined;
        if (dto.numero_serie) {
          const parNumero = await produits.findOne({ where: { numero_serie: dto.numero_serie } });
          if (!parNumero) throw new NotFoundException('Produit non trouvé');
          if (produitId && parNumero && produitId !== parNumero.id) {
            throw new BadRequestException('Les références produit fournies sont incohérentes.');
          }
          produitId = parNumero?.id || produitId;
        }
        if (dto.code_qr) {
          const qr = await codesQr.findOne({
            where: [{ code: dto.code_qr }, ...(this.estUuid(dto.code_qr) ? [{ id: dto.code_qr }] : [])],
          });
          if (!qr) throw new NotFoundException('Produit non trouvé');
          qrIdFourni = qr.id;
          const idDepuisQr = qr.produit_id || (await produits.findOne({ where: { code_qr_id: qr.id } }))?.id;
          if (!idDepuisQr) throw new NotFoundException('Produit non trouvé');
          if (produitId && idDepuisQr && produitId !== idDepuisQr) {
            throw new BadRequestException('Les références produit fournies sont incohérentes.');
          }
          produitId = idDepuisQr || produitId;
        }
        if (!produitId) throw new NotFoundException('Produit non trouvé');

        const produit = await produits.createQueryBuilder('produit')
          .where('produit.id = :produitId', { produitId })
          .setLock('pessimistic_write')
          .getOne();
        if (!produit) throw new NotFoundException('Produit non trouvé');
        const produitAvecLot = await produits.findOne({
          where: { id: produit.id },
          relations: { lotProduit: true },
        });
        verifierAccesProduit(utilisateur, produitAvecLot?.lotProduit?.id_entreprise_ref);

        const qrProduit = produit.code_qr_id
          ? await codesQr.createQueryBuilder('qr').where('qr.id = :id', { id: produit.code_qr_id })
              .setLock('pessimistic_write').getOne()
          : await codesQr.createQueryBuilder('qr').where('qr.produit_id = :id', { id: produit.id })
              .setLock('pessimistic_write').getOne();
        if (qrIdFourni && qrProduit?.id !== qrIdFourni) {
          throw new ConflictException('Le QR code fourni n’est pas celui rattaché à ce produit.');
        }
        if (produit.statut_stock === StatutStock.DISTRIBUE || qrProduit?.statut === StatutCodeQr.DISTRIBUE) {
          throw new ConflictException('Ce produit a déjà été distribué.');
        }
        if (produit.statut_stock !== StatutStock.EN_STOCK) {
          throw new ConflictException('Ce produit n’est pas éligible : il doit être en stock.');
        }
        if (!qrProduit || qrProduit.statut !== StatutCodeQr.ACTIVE) {
          throw new ConflictException('Le QR code du produit doit être actif pour permettre sa distribution.');
        }
        const dateCaptureAppareil = new Date(dto.date_capture_appareil);
        if (dateCaptureAppareil.getTime() > Date.now() + 5 * 60 * 1000) {
          throw new BadRequestException('La date de capture appareil ne peut pas être dans le futur.');
        }

        let projetAssocie: Projet | null = null;
        if (dto.projet_id) {
          projetAssocie = await manager.getRepository(Projet).findOne({
            where: { id: dto.projet_id },
            relations: { bailleur: true, ministere: true },
          });
          if (!projetAssocie) {
            throw new NotFoundException(`Projet "${dto.projet_id}" introuvable.`);
          }
        }

        const nomProjetResolu =
          projetAssocie?.titre ||
          dto.nom_projet?.trim() ||
          'Distribution terrain';
        const bailleurResolu =
          projetAssocie?.bailleur?.name ||
          projetAssocie?.nom_bailleur ||
          projetAssocie?.ministere?.name ||
          projetAssocie?.nom_ministere ||
          dto.responsable_financement?.trim() ||
          'Non rattaché';

        const distribution = manager.create(Distribution, {
          canal: dto.canal,
          produit_id: produit.id,
          produit,
          beneficiaire: dto.beneficiaire.trim(),
          nom_beneficiaire: dto.nom_beneficiaire.trim(),
          prenom_beneficiaire: dto.prenom_beneficiaire.trim(),
          piece_identite: dto.piece_identite.trim(),
          nom_projet: nomProjetResolu,
          type_projet: dto.type_projet.trim(),
          responsable_financement: bailleurResolu,
          responsable_distributeur: this.nomUtilisateur(utilisateur, dto.responsable_distributeur),
          region: dto.region.trim(),
          commune: dto.commune.trim(),
          district: dto.district.trim(),
          localite: dto.localite.trim(),
          prix: dto.canal === 'subventionne' ? dto.prix : null,
          statut_paiement: dto.canal === 'subventionne'
            ? dto.statut_paiement
            : StatutPaiementDistribution.NON_APPLICABLE,
          latitude: dto.latitude,
          longitude: dto.longitude,
          precision_gps: dto.precision_gps ?? null,
          date_capture_appareil: dateCaptureAppareil,
          // Horodatage métier généré par le serveur, distinct du temps du terminal.
          date_distribution: new Date(),
        });
        const distributionEnregistree = await manager.save(Distribution, distribution);

        const preuves = fichiersStockes.map((fichier) => manager.create(PiecePreuve, {
          type_source: TypeSourcePiecePreuve.DISTRIBUTION,
          url_fichier: fichier.url,
          type_mime: fichier.typeMime,
          distribution_id: distributionEnregistree.id,
          distribution: distributionEnregistree,
          source_type: 'distribution',
          source_id: distributionEnregistree.id,
          date_capture: new Date(),
        }));
        await manager.save(PiecePreuve, preuves);

        produit.statut_stock = StatutStock.DISTRIBUE;
        qrProduit.statut = StatutCodeQr.DISTRIBUE;
        await produits.save(produit);
        await codesQr.save(qrProduit);

        if (produit.entrepot_id) {
          await manager
            .getRepository(Entrepot)
            .createQueryBuilder()
            .update(Entrepot)
            .set({ stock_disponible: () => 'GREATEST(stock_disponible - 1, 0)' })
            .where('id = :id', { id: produit.entrepot_id })
            .execute();
        }

        const beneficiaireRepo = manager.getRepository(Beneficiaire);
        const beneficiaireCible = dto.beneficiaire_id
          ? await beneficiaireRepo.findOne({ where: { id: dto.beneficiaire_id } })
          : await beneficiaireRepo.findOne({
              where: [
                { numero_serie: produit.numero_serie },
                { cin: dto.piece_identite.trim() },
              ],
            });
        if (beneficiaireCible) {
          beneficiaireCible.statut_achat = StatutAchatMenage.VALIDEE;
          beneficiaireCible.achat_validee = true;
          beneficiaireCible.produit_id = produit.id;
          beneficiaireCible.distribution_id = distributionEnregistree.id;
          if (projetAssocie) {
            beneficiaireCible.projet_id = projetAssocie.id;
          }
          await beneficiaireRepo.save(beneficiaireCible);
        }

        produit.codeQr = qrProduit;
        distributionEnregistree.produit = produit;
        distributionEnregistree.piecesPreuve = preuves;
        return distributionEnregistree;
      });
      try {
        this.eventEmitter.emit('distribution.confirmed', {
          distribution_id: distributionEnregistree.id,
          produit_id: distributionEnregistree.produit_id,
          acteur_id: utilisateur.id,
          date_distribution: distributionEnregistree.date_distribution,
        });
      } catch (error) {
        this.logger.error(
          `Échec d'émission de l'événement distribution.confirmed pour ${distributionEnregistree.id}.`,
          error instanceof Error ? error.stack : undefined,
        );
      }
      return distributionEnregistree;
    } catch (error) {
      this.logger.warn(
        `Échec de persistance de la distribution pour le produit ${dto.produit_id}: ${error instanceof Error ? error.message : 'erreur inconnue'}`,
      );
      await Promise.all(fichiersStockes.map((fichier) => fs.rm(fichier.chemin, { force: true }).catch(() => undefined)));
      throw error;
    }
  }

  private estUuid(valeur: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(valeur);
  }

  private async persisterFichier(fichier: Express.Multer.File): Promise<FichierDistributionStocke> {
    await fs.mkdir(this.repertoireStockage, { recursive: true });
    const extensions: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/heic': '.heic',
      'image/heif': '.heif',
    };
    const typeMime = fichier.mimetype.toLowerCase();
    const nom = `distribution_${Date.now()}_${randomUUID()}${extensions[typeMime] || '.jpg'}`;
    const chemin = path.join(this.repertoireStockage, nom);
    await fs.writeFile(chemin, fichier.buffer);
    const baseUrl = process.env.APP_URL || process.env.PUBLIC_BASE_URL || 'http://localhost:3000';

    return {
      nom,
      chemin,
      url: `${baseUrl.replace(/\/+$/, '')}/uploads/preuves/${nom}`,
      typeMime,
    };
  }

  private nomUtilisateur(utilisateur: User, nomFourni?: string): string {
    const nom = `${utilisateur.firstName || ''} ${utilisateur.lastName || ''}`.trim();
    return nom || utilisateur.username || utilisateur.email || nomFourni?.trim() || 'Agent de distribution';
  }
}
