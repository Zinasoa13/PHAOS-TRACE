import {
  Injectable,
  Logger,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as crypto from 'crypto';
import { LotImport, StatutLotImport } from './entities/lot-import.entity';
import { ExcelParserService } from './excel-parser.service';
import { ResultatParseDto } from './dto/resultat-parse.dto';
import {
  SerialLotGeneratorService,
  ProduitEnrichi,
  ResultatEnrichissement,
} from './serial-lot-generator.service';
import {
  ControleConformiteService,
  RapportConformiteLot,
  ResultatControleLigne,
} from './controle-conformite.service';

@Injectable()
export class ImportsService {
  private readonly logger = new Logger(ImportsService.name);

  /** Types MIME autorisés pour l'import */
  static readonly ALLOWED_MIME_TYPES: string[] = [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // .xlsx
    'application/vnd.ms-excel',                                           // .xls
    'text/csv',
    'application/csv',
    'text/plain',                                                          // .csv (certains OS)
  ];

  /** Extensions de fichier autorisées */
  static readonly ALLOWED_EXTENSIONS: string[] = ['.xlsx', '.xls', '.csv'];

  constructor(
    @InjectRepository(LotImport)
    private readonly lotImportRepository: Repository<LotImport>,
    private readonly excelParserService: ExcelParserService,
    private readonly serialLotGeneratorService: SerialLotGeneratorService,
    private readonly controleConformiteService: ControleConformiteService,
  ) {}

  // ---------------------------------------------------------------------------
  // Méthodes utilitaires
  // ---------------------------------------------------------------------------

  /**
   * Calcule l'empreinte SHA-256 (hex, 64 caractères) du buffer du fichier.
   */
  calculerEmpreinte(buffer: Buffer): string {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  /**
   * Vérifie si un LotImport avec la même empreinte existe déjà en base.
   * Retourne le plus récent, ou null si aucun doublon.
   */
  async verifierDoublon(empreinte: string): Promise<LotImport | null> {
    return this.lotImportRepository.findOne({
      where: { empreinte_fichier: empreinte },
      order: { date_creation: 'DESC' },
    });
  }

  /**
   * Valide le type MIME et l'extension du fichier uploadé.
   * Lance UnsupportedMediaTypeException si le format n'est pas autorisé.
   */
  validerTypeFichier(nomFichier: string, mimeType: string): void {
    const ext = '.' + (nomFichier.split('.').pop() ?? '').toLowerCase();
    const extAutorisee = ImportsService.ALLOWED_EXTENSIONS.includes(ext);
    const mimeAutorise = ImportsService.ALLOWED_MIME_TYPES.includes(mimeType);

    if (!extAutorisee || !mimeAutorise) {
      throw new UnsupportedMediaTypeException(
        `Format de fichier non autorisé. ` +
          `Extensions acceptées : ${ImportsService.ALLOWED_EXTENSIONS.join(', ')}. ` +
          `Type MIME reçu : "${mimeType}".`,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Traitement principal — Upload & historisation (Tâche 2.2)
  // ---------------------------------------------------------------------------

  /**
   * Traite le fichier uploadé :
   *  1. Calcule l'empreinte SHA-256.
   *  2. Détecte les doublons (avertissement uniquement — un nouveau LotImport est quand même créé).
   *  3. Insère immédiatement une entrée LotImport avec statut 'en_cours'.
   *
   * @param nomFichier  Nom original du fichier (file.originalname).
   * @param buffer      Contenu binaire du fichier en mémoire (file.buffer).
   */
  async traiterFichierImport(
    nomFichier: string,
    buffer: Buffer,
  ): Promise<{
    lotImport: LotImport;
    empreinte: string;
    estDoublon: boolean;
    lotImportExistant?: LotImport;
  }> {
    // 1. Empreinte SHA-256
    const empreinte = this.calculerEmpreinte(buffer);
    this.logger.log(
      `Empreinte SHA-256 calculée : ${empreinte} pour le fichier "${nomFichier}"`,
    );

    // 2. Détection de doublon
    const lotImportExistant = await this.verifierDoublon(empreinte);
    const estDoublon = !!lotImportExistant;

    if (estDoublon && lotImportExistant) {
      this.logger.warn(
        `⚠️ Doublon détecté : le fichier "${nomFichier}" a la même empreinte ` +
          `que l'import du ${lotImportExistant.date_creation.toISOString()} ` +
          `(ID: ${lotImportExistant.id}). Un nouvel enregistrement est quand même créé.`,
      );
    }

    // 3. Insertion de la nouvelle ligne d'historique
    const lotImport = this.lotImportRepository.create({
      nom_fichier: nomFichier,
      empreinte_fichier: empreinte,
      nombre_lignes: 0,                   // sera mis à jour après le parsing
      statut: StatutLotImport.EN_COURS,
    });

    const saved = await this.lotImportRepository.save(lotImport);
    this.logger.log(
      `LotImport enregistré : ID=${saved.id}, statut=${saved.statut}, ` +
        `fichier="${saved.nom_fichier}"`,
    );

    return {
      lotImport: saved,
      empreinte,
      estDoublon,
      lotImportExistant: estDoublon ? (lotImportExistant ?? undefined) : undefined,
    };
  }

  // ---------------------------------------------------------------------------
  // Parsing & normalisation (Tâche 2.3)
  // ---------------------------------------------------------------------------

  /**
   * Lance le parsing du fichier Excel / CSV via ExcelParserService,
   * puis met à jour le champ `nombre_lignes` sur l'enregistrement LotImport.
   *
   * @param lotImportId  UUID de l'entrée LotImport déjà créée.
   * @param buffer       Buffer binaire du fichier.
   * @returns ResultatParseDto contenant les produits normalisés et les lignes en erreur.
   */
  async parserEtMettreAJourLignes(
    lotImportId: string,
    buffer: Buffer,
  ): Promise<ResultatParseDto> {
    // 1. Parsing du fichier
    const resultat = await this.excelParserService.mapperColonnes(buffer);

    // 2. Mise à jour de nombre_lignes sur le LotImport
    await this.lotImportRepository.update(
      { id: lotImportId },
      { nombre_lignes: resultat.total_lignes },
    );

    this.logger.log(
      `LotImport ID=${lotImportId} mis à jour : ` +
        `nombre_lignes=${resultat.total_lignes} ` +
        `(${resultat.lignes_valides} valides, ${resultat.lignes_invalides} rejetées)`,
    );

    return resultat;
  }

  // ---------------------------------------------------------------------------
  // Attribution des numéros de série et codes de lot (Tâche 2.4)
  // ---------------------------------------------------------------------------

  /**
   * Attribue à chaque produit normalisé un numéro de série unique (PHS-...)
   * et une référence de lot (LOT-...) en appelant SerialLotGeneratorService.
   *
   * Les séquences sont réservées atomiquement côté PostgreSQL pour éviter
   * toute collision avec des imports simultanés ou des produits existants.
   *
   * @param produits        Produits normalisés issus de parserEtMettreAJourLignes().
   * @param codeEntreprise  Code court de l'entreprise (ex: "FBA").
   * @param idEntreprise    UUID de l'entreprise (facultatif, pour rattachement des lots).
   * @returns               Résultat d'enrichissement avec produits enrichis + stats lots.
   */
  async attribuerNumerosSerie(
    produits: import('./dto/produit-parse.dto').ProduitParseDto[],
    codeEntreprise: string,
    idEntreprise?: string,
  ): Promise<ResultatEnrichissement> {
    this.logger.log(
      `Démarrage attribution numéros de série pour ${produits.length} produit(s), ` +
        `entreprise="${codeEntreprise}"`,
    );

    const resultat = await this.serialLotGeneratorService.enrichirProduits(
      produits,
      codeEntreprise,
      idEntreprise,
    );

    this.logger.log(
      `Attribution terminée : ${resultat.produits.length} numéro(s) attribué(s), ` +
        `${resultat.lots_crees} lot(s) créé(s), ${resultat.lots_reutilises} réutilisé(s)`,
    );

    return resultat;
  }

  /**
   * Pipeline complet d'enrichissement après upload :
   *   1. Parse le fichier (Tâche 2.3)
   *   2. Met à jour nombre_lignes sur LotImport
   *   3. Attribue numéros de série et codes de lot (Tâche 2.4)
   *
   * @param lotImportId     UUID du LotImport déjà créé.
   * @param buffer          Buffer binaire du fichier.
   * @param codeEntreprise  Code court de l'entreprise.
   * @param idEntreprise    UUID de l'entreprise (facultatif).
   */
  async parserEtEnrichir(
    lotImportId: string,
    buffer: Buffer,
    codeEntreprise: string,
    idEntreprise?: string,
  ): Promise<{
    parse: ResultatParseDto;
    enrichissement: ResultatEnrichissement;
    produitsEnrichis: ProduitEnrichi[];
  }> {
    // Étape 2.3 — Parsing + mise à jour nombre_lignes
    const parse = await this.parserEtMettreAJourLignes(lotImportId, buffer);

    // Étape 2.4 — Attribution numéros de série + codes de lot
    const enrichissement = await this.attribuerNumerosSerie(
      parse.produits,
      codeEntreprise,
      idEntreprise,
    );

    return {
      parse,
      enrichissement,
      produitsEnrichis: enrichissement.produits,
    };
  }

  // ---------------------------------------------------------------------------
  // Contrôle automatique de conformité & calcul du score de risque (Tâche 2.5)
  // ---------------------------------------------------------------------------

  /**
   * Évalue la conformité d'une liste de produits et génère le rapport synthétique du lot (Tâche 2.5).
   *
   * @param produits Produits enrichis de numéros de série et lots.
   * @returns Rapport de conformité synthétique avec dérives, taux et scores de risque.
   */
  evaluerConformiteLot(
    produits: ProduitEnrichi[],
  ): RapportConformiteLot<ProduitEnrichi> {
    this.logger.log(
      `Soumission de ${produits.length} produit(s) au moteur de contrôle de conformité`,
    );

    const rapport = this.controleConformiteService.controlerLot(produits);

    this.logger.log(
      `Rapport de conformité généré : ${rapport.nb_conformes} conforme(s), ` +
        `${rapport.nb_non_conformes_mineur} mineur(s), ${rapport.nb_non_conformes_majeur} majeur(s) ` +
        `— Statut global: ${rapport.statut_global}`,
    );

    return rapport;
  }

  /**
   * Pipeline d'importation complet de bout en bout (Tâches 2.2 à 2.5) :
   *   1. Parse et normalise les lignes du fichier Excel/CSV (Tâche 2.3)
   *   2. Met à jour le nombre de lignes sur LotImport
   *   3. Attribue les numéros de série et codes de lot sans collision (Tâche 2.4)
   *   4. Exécute le contrôle automatique de conformité et calcul de risque (Tâche 2.5)
   *
   * @param lotImportId    UUID du LotImport existant.
   * @param buffer         Buffer binaire du fichier.
   * @param codeEntreprise Code de l'entreprise importatrice.
   * @param idEntreprise   UUID de l'entreprise (facultatif).
   */
  async executerPipelineImport(
    lotImportId: string,
    buffer: Buffer,
    codeEntreprise: string,
    idEntreprise?: string,
  ): Promise<{
    parse: ResultatParseDto;
    enrichissement: ResultatEnrichissement;
    conformite: RapportConformiteLot<ProduitEnrichi>;
  }> {
    // Étape 2.3 & 2.4 : Parsing et enrichissement séquentiel
    const { parse, enrichissement, produitsEnrichis } = await this.parserEtEnrichir(
      lotImportId,
      buffer,
      codeEntreprise,
      idEntreprise,
    );

    // Étape 2.5 : Contrôle automatique de conformité et rapport synthétique
    const conformite = this.evaluerConformiteLot(produitsEnrichis);

    return {
      parse,
      enrichissement,
      conformite,
    };
  }
}
