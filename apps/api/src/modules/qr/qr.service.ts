import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { CodeQR, StatutCodeQr } from './entities/code-qr.entity/code-qr.entity';
import { Produit } from '../products/entities/produit.entity';
import { QrCodeGeneratorService } from './qr-code-generator.service';
import { QrStorageService } from './qr-storage/qr-storage.service';

/**
 * Résultat de la génération par lot des QR codes.
 */
export interface ResultatGenerationBatch {
  /** Nombre de numéros de série demandés. */
  nombre_saisies: number;
  /** Nombre de QR codes réellement créés. */
  nombres_generes: number;
  /** Numéros de série introuvables parmi les produits (non générés). */
  nombres_inconnus: string[];
  /** QR codes persistés (avec statut initial 'non-attribue'). */
  qrcodes: CodeQR[];
}

/**
 * Service de génération, de stockage et de persistance des QR codes (Tâche 3.2).
 */
@Injectable()
export class QrService {
  private readonly logger = new Logger(QrService.name);

  constructor(
    @InjectRepository(CodeQR)
    private readonly codeQrRepository: Repository<CodeQR>,
    @InjectRepository(Produit)
    private readonly produitRepository: Repository<Produit>,
    private readonly qrCodeGeneratorService: QrCodeGeneratorService,
    private readonly qrStorageService: QrStorageService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  // ---------------------------------------------------------------------------
  // API publique
  // ---------------------------------------------------------------------------

  /**
   * Génère, stocke et persiste en lot les QR codes pour une liste de numéros
   * de série de produits.
   *
   * Chaque QR code est :
   *  - généré (payload signé HMAC + PNG HD + SVG),
   *  - enregistré sur le stockage (disque local) avec génération de l'`url_image`,
   *  - persisté en base dans `codes_qr` avec le statut initial `non-attribue`.
   *
   * L'insertion par lot (`save` transactionnel) est exécutée dans une seule
   * transaction : en cas d'interruption, aucune génération partielle n'est
   * validée côté base de données.
   *
   * @param numeroSeries Liste des numéros de série à traiter (ex: ["PHS-2026-FBA-000042"]).
   */
  async genererBatch(
    numeroSeries: string[],
  ): Promise<ResultatGenerationBatch> {
    const codes = [
      ...new Set(
        (numeroSeries ?? [])
          .map((code) => String(code ?? '').trim())
          .filter((code) => code.length > 0),
      ),
    ];

    if (codes.length === 0) {
      return {
        nombre_saisies: 0,
        nombres_generes: 0,
        nombres_inconnus: [],
        qrcodes: [],
      };
    }

    this.logger.log(
      `Génération par lot de QR codes : ${codes.length} demande(s) entrante(s).`,
    );

    // 1. Récupération des produits rattachés (un QR code par produit)
    const produits = await this.produitRepository.find({
      where: { numero_serie: In(codes) },
    });
    const produitsParSerie = new Map<string, Produit>();
    for (const produit of produits) {
      produitsParSerie.set(produit.numero_serie, produit);
    }

    // 2. Génération + stockage des images pour chaque produit connu
    const dossiers: {
      code: string;
      urlImage: string;
      produitId: string;
    }[] = [];
    const nombresInconnus: string[] = [];

    for (const numeroSerie of codes) {
      const produit = produitsParSerie.get(numeroSerie);
      if (!produit) {
        nombresInconnus.push(numeroSerie);
        continue;
      }

      const dossier = await this.genererEtEnregistrer(numeroSerie, produit);
      if (dossier) {
        dossiers.push(dossier);
      }
    }

    // 3. Insertion par lot (transaction unique) des QR codes avec statut initial
    const qrcodes: CodeQR[] = dossiers.map((dossier) =>
      this.codeQrRepository.create({
        code: dossier.code,
        url_image: dossier.urlImage,
        statut: StatutCodeQr.NON_ATTRIBUE,
        date_generation: new Date(),
        date_activation: undefined,
        produit_id: dossier.produitId,
      }),
    );

    let qrcodesCrees: CodeQR[] = [];
    if (qrcodes.length > 0) {
      await this.dataSource.transaction(async (manager) => {
        const repository = manager.getRepository(CodeQR);
        qrcodesCrees = await repository.save(qrcodes);
      });
    }

    this.logger.log(
      `Génération par lot terminée : ${qrcodesCrees.length} QR code(s) persisté(s) ` +
        `sur ${dossiers.length} produit(s) (dont ${nombresInconnus.length} inconnu(s)).`,
    );

    return {
      nombre_saisies: codes.length,
      nombres_generes: qrcodesCrees.length,
      nombres_inconnus: nombresInconnus,
      qrcodes: qrcodesCrees,
    };
  }

  /**
   * Génère, stocke et persiste un unique QR code pour un numéro de série,
   * avec le statut initial `non-attribue`.
   *
   * @param numeroSerie Numéro de série du produit (ex: `PHS-2026-FBA-000042`).
   */
  async genererEtPersisterUnitaire(
    numeroSerie: string,
  ): Promise<CodeQR> {
    const produit = await this.produitRepository.findOne({
      where: { numero_serie: numeroSerie },
    });

    if (!produit) {
      throw new NotFoundException(
        `Aucun produit avec le numéro de série "${numeroSerie}" n'a été trouvé.`,
      );
    }

    const dossier = await this.genererEtEnregistrer(numeroSerie, produit);
    if (!dossier) {
      throw new NotFoundException(
        `Échec de la génération du QR code pour le numéro de série "${numeroSerie}".`,
      );
    }

    const [qrcode] = await this.dataSource.transaction(async (manager) => {
      const qrcodes = [
        this.codeQrRepository.create({
          code: dossier.code,
          url_image: dossier.urlImage,
          statut: StatutCodeQr.NON_ATTRIBUE,
          date_generation: new Date(),
          date_activation: undefined,
          produit_id: dossier.produitId,
        }),
      ];
      const repository = manager.getRepository(CodeQR);
      return repository.save(qrcodes);
    });

    return qrcode;
  }

  // ---------------------------------------------------------------------------
  // Méthodes privées
  // ---------------------------------------------------------------------------

  /**
   * Génère le QR code (PNG HD) pour un produit, l'enregistre sur le stockage
   * et retourne le chemin d'enregistrement (code, url_image, produit_id).
   */
  private async genererEtEnregistrer(
    numeroSerie: string,
    produit: Produit,
  ): Promise<{ code: string; urlImage: string; produitId: string } | null> {
    const resultat = await this.qrCodeGeneratorService.genererQrCodeComplet(
      numeroSerie,
    );

    const code = this.genererCodeQr(numeroSerie);
    const urlImage = await this.qrStorageService.sauvegarderImage(
      resultat.png_buffer,
      code,
    );

    return { code, urlImage, produitId: produit.id };
  }

  /**
   * Dérive le code métier unique du QR code à partir du numéro de série.
   * Format : `QR-PHS-2026-FBA-000042`
   */
  private genererCodeQr(numeroSerie: string): string {
    const serieSanitise = numeroSerie.replace(/[^A-Za-z0-9]/g, '');
    return `QR-${serieSanitise}`;
  }
}
