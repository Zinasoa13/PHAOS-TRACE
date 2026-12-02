import {
  Injectable,
  Logger,
  UnsupportedMediaTypeException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import * as crypto from 'crypto';
import { LotImport, StatutLotImport } from './entities/lot-import.entity';
import { Produit } from '../products/entities/produit.entity';
import {
  Beneficiaire,
  StatutAchatMenage,
} from '../beneficiaires/entities/beneficiaire.entity';
import { ExcelParserService } from './excel-parser.service';
import { ResultatParseDto } from './dto/resultat-parse.dto';
import { UpdateImportRowDto } from './dto/update-import-row.dto';
import { ResultatImportMenageDto } from './dto/import-excel-menage.dto';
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
import { DolibarrService } from '../dolibarr/dolibarr/dolibarr.service';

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
    @InjectRepository(Produit)
    private readonly produitRepository: Repository<Produit>,
    @InjectRepository(Beneficiaire)
    private readonly beneficiaireRepository: Repository<Beneficiaire>,
    private readonly dataSource: DataSource,
    private readonly excelParserService: ExcelParserService,
    private readonly serialLotGeneratorService: SerialLotGeneratorService,
    private readonly controleConformiteService: ControleConformiteService,
    private readonly dolibarrService: DolibarrService,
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

  async listerImports(): Promise<
    Array<LotImport & { type_import: 'produits' | 'menages' }>
  > {
    const [lots, menageLots] = await Promise.all([
      this.lotImportRepository.find({ order: { date_creation: 'DESC' } }),
      this.beneficiaireRepository
        .createQueryBuilder('b')
        .select('DISTINCT b.lot_import_id', 'lot_import_id')
        .where('b.lot_import_id IS NOT NULL')
        .getRawMany<{ lot_import_id: string }>(),
    ]);

    const menageLotIds = new Set(menageLots.map((r) => r.lot_import_id));
    return lots.map((lot) =>
      Object.assign(lot, {
        type_import: (menageLotIds.has(lot.id) ? 'menages' : 'produits') as
          | 'produits'
          | 'menages',
      }),
    );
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

    const lignes = conformite.details.map(({ produit, statut_conformite, score_risque, motifs }) =>
      this.produitRepository.create({
        numero_serie: produit.numero_serie_genere,
        id_produit:
          produit.id_produit ||
          produit.numero_serie_genere.split('-').pop() ||
          undefined,
        entreprise: produit.entreprise || codeEntreprise,
        modele: produit.modele,
        categorie: produit.categorie,
        combustible: produit.combustible,
        materiau: produit.materiau,
        prix_indicatif: produit.prix_indicatif,
        masse: produit.masse,
        rendement: produit.rendement,
        economie_combustible: produit.economie_combustible,
        dimensions: produit.dimensions,
        chambre_combustion: produit.chambre_combustion,
        epaisseur_insert: produit.epaisseur_insert,
        epaisseur_coque: produit.epaisseur_coque,
        hauteur_pose_marmite: produit.hauteur_pose_marmite,
        duree_vie: produit.duree_vie,
        unites: produit.unites ?? 1,
        reference_lot: produit.reference_lot_generee,
        lot_import_id: lotImportId,
        lot_produit_id: produit.lot_produit_id,
        statut_conformite,
        score_risque,
        motifs_non_conformite: motifs,
      }),
    );
    if (lignes.length) await this.produitRepository.save(lignes);

    return {
      parse,
      enrichissement,
      conformite,
    };
  }

  // ---------------------------------------------------------------------------
  // Édition en ligne & consultation du tableau d'import (Tâche 2.6)
  // ---------------------------------------------------------------------------

  /**
   * Met à jour une ligne du tableau d'importation sans modifier son numéro de série (Tâche 2.6).
   * Recalcule immédiatement le statut de conformité et le score de risque via ControleConformiteService.
   */
  async mettreAJourLigne(
    lotImportId: string,
    rowId: string,
    updateDto: UpdateImportRowDto,
  ): Promise<Produit> {
    const produit = await this.produitRepository.findOne({
      where: [{ id: rowId, lot_import_id: lotImportId }, { id: rowId }],
    });

    if (!produit) {
      throw new NotFoundException(`Ligne de produit introuvable (ID: ${rowId}).`);
    }

    // Mise à jour unilatérale des cellules éditables (le numéro de série reste strictement inchangé)
    if (updateDto.modele !== undefined) produit.modele = updateDto.modele;
    if (updateDto.categorie !== undefined) produit.categorie = updateDto.categorie;
    if (updateDto.combustible !== undefined) produit.combustible = updateDto.combustible;
    if (updateDto.materiau !== undefined) produit.materiau = updateDto.materiau;
    if (updateDto.prix_indicatif !== undefined) produit.prix_indicatif = updateDto.prix_indicatif;
    if (updateDto.masse !== undefined) produit.masse = updateDto.masse;
    if (updateDto.rendement !== undefined) produit.rendement = updateDto.rendement;
    if (updateDto.economie_combustible !== undefined) {
      produit.economie_combustible = updateDto.economie_combustible;
    }
    if (updateDto.dimensions !== undefined) produit.dimensions = updateDto.dimensions;
    if (updateDto.chambre_combustion !== undefined) produit.chambre_combustion = updateDto.chambre_combustion;
    if (updateDto.epaisseur_insert !== undefined) produit.epaisseur_insert = updateDto.epaisseur_insert;
    if (updateDto.epaisseur_coque !== undefined) produit.epaisseur_coque = updateDto.epaisseur_coque;
    if (updateDto.hauteur_pose_marmite !== undefined) {
      produit.hauteur_pose_marmite = updateDto.hauteur_pose_marmite;
    }
    if (updateDto.duree_vie !== undefined) produit.duree_vie = updateDto.duree_vie;
    if (updateDto.unites !== undefined) produit.unites = updateDto.unites;
    if (updateDto.reference_lot !== undefined) produit.reference_lot = updateDto.reference_lot;

    // Recalcul en temps réel de la conformité et du score de risque
    const evaluation = this.controleConformiteService.evaluerLigne({
      numero_serie: produit.numero_serie,
      modele: produit.modele,
      categorie: produit.categorie || '',
      combustible: produit.combustible || '',
      materiau: produit.materiau,
      prix_indicatif: produit.prix_indicatif,
      masse: produit.masse,
      rendement: produit.rendement,
      economie_combustible: produit.economie_combustible,
      dimensions: produit.dimensions,
      reference_lot: produit.reference_lot,
      numero_ligne: 0,
    });

    produit.statut_conformite = evaluation.statut_conformite;
    produit.score_risque = evaluation.score_risque;
    produit.motifs_non_conformite = evaluation.motifs;

    const saved = await this.produitRepository.save(produit);
    this.logger.log(
      `Ligne mise à jour : ID=${saved.id}, Numéro de série inchangé="${saved.numero_serie}", Statut=${saved.statut_conformite}`,
    );

    return saved;
  }

  /**
   * Récupère la liste de tous les produits associés à un lot d'import (Tâche 2.6).
   */
  async obtenirProduitsParLot(lotImportId: string): Promise<Produit[]> {
    return this.produitRepository.find({
      where: { lot_import_id: lotImportId },
      order: { date_creation: 'ASC' },
    });
  }

  /**
   * Envoie vers Dolibarr les fiches produits d'un lot d'import qui n'ont pas
   * encore d'identifiant Dolibarr. Le payload Dolibarr ne contient jamais de
   * QR code : uniquement les champs et valeurs de la fiche produit.
   */
  async synchroniserProduitsDolibarr(lotImportId: string): Promise<{
    total: number;
    synchronises: number;
    ignores: number;
    succes: { numero_serie: string; id_dolibarr: string }[];
    echecs: { numero_serie: string; erreur: string }[];
  }> {
    const produits = await this.obtenirProduitsParLot(lotImportId);
    const aSynchroniser = produits.filter((produit) => !produit.id_produit_dolibarr);
    const ignores = produits.length - aSynchroniser.length;

    if (aSynchroniser.length === 0) {
      return {
        total: produits.length,
        synchronises: 0,
        ignores,
        succes: [],
        echecs: [],
      };
    }

    const resultat = await this.dolibarrService.envoyerBatchFichesProduits(
      aSynchroniser,
    );

    const succes: { numero_serie: string; id_dolibarr: string }[] = [];
    for (const envoi of resultat.succes) {
      const produit = aSynchroniser.find(
        (candidat) => candidat.numero_serie === envoi.ref,
      );
      if (!produit) continue;
      produit.id_produit_dolibarr = envoi.id_dolibarr;
      await this.produitRepository.save(produit);
      succes.push({
        numero_serie: produit.numero_serie,
        id_dolibarr: envoi.id_dolibarr,
      });
    }

    this.logger.log(
      `Synchronisation Dolibarr du lot ${lotImportId} : ` +
        `${succes.length} fiche(s) envoyée(s), ${resultat.echecs.length} échec(s), ${ignores} déjà synchronisée(s).`,
    );

    return {
      total: produits.length,
      synchronises: succes.length,
      ignores,
      succes,
      echecs: resultat.echecs,
    };
  }

  /**
   * Tâche 1.3 — Importe un fichier Excel/CSV de ménages (Nom, Entreprise, Téléphone,
   * Village, Région, Ménage, Achat validée / non-validée) au sein d'une transaction TypeORM,
   * avec dédoublonnage sur (menage, village, region, entreprise).
   */
  async importerFichierMenages(
    nomFichier: string,
    buffer: Buffer,
  ): Promise<ResultatImportMenageDto> {
    const { lotImport, empreinte, estDoublon } =
      await this.traiterFichierImport(nomFichier, buffer);

    const parse = await this.excelParserService.mapperColonnesMenages(buffer);

    const stats = await this.dataSource.transaction(async (manager) => {
      const lotRepo = manager.getRepository(LotImport);
      const beneficiaireRepo = manager.getRepository(Beneficiaire);

      let menagesCrees = 0;
      let menagesLiesOuMisAJour = 0;
      let achatsValides = 0;
      let achatsNonValides = 0;

      for (const ligne of parse.menages) {
        const existant = await beneficiaireRepo.findOne({
          where: {
            menage: ligne.menage,
            village: ligne.village,
            region: ligne.region,
            entreprise: ligne.entreprise,
          },
        });

        if (existant) {
          existant.nom_chef_menage = ligne.nom;
          existant.nom = ligne.nom;
          existant.telephone = ligne.telephone ?? existant.telephone ?? null;
          existant.achat_validee = ligne.achat_validee;
          existant.statut_achat = ligne.statut_achat;
          existant.lot_import_id = lotImport.id;
          await beneficiaireRepo.save(existant);
          menagesLiesOuMisAJour += 1;
        } else {
          const nouveau = beneficiaireRepo.create({
            nom_chef_menage: ligne.nom,
            nom: ligne.nom,
            entreprise: ligne.entreprise,
            telephone: ligne.telephone ?? null,
            village: ligne.village,
            region: ligne.region,
            menage: ligne.menage,
            achat_validee: ligne.achat_validee,
            statut_achat: ligne.statut_achat,
            lot_import_id: lotImport.id,
          });
          await beneficiaireRepo.save(nouveau);
          menagesCrees += 1;
        }

        if (ligne.statut_achat === StatutAchatMenage.VALIDEE) {
          achatsValides += 1;
        } else {
          achatsNonValides += 1;
        }
      }

      await lotRepo.update(
        { id: lotImport.id },
        {
          nombre_lignes: parse.total_lignes,
          statut: StatutLotImport.VALIDE,
        },
      );

      return {
        menagesCrees,
        menagesLiesOuMisAJour,
        achatsValides,
        achatsNonValides,
      };
    });

    this.logger.log(
      `[IMPORT MÉNAGES] Lot=${lotImport.id} | Valides=${parse.lignes_valides} | Erreurs=${parse.lignes_invalides} | Créés=${stats.menagesCrees} | Liés/MAJ=${stats.menagesLiesOuMisAJour}`,
    );

    return {
      import_id: lotImport.id,
      nom_fichier: lotImport.nom_fichier,
      empreinte_sha256: empreinte,
      est_doublon: estDoublon,
      total_lignes: parse.total_lignes,
      lignes_valides: parse.lignes_valides,
      lignes_invalides: parse.lignes_invalides,
      menages_crees: stats.menagesCrees,
      menages_lies_ou_mis_a_jour: stats.menagesLiesOuMisAJour,
      achats_valides: stats.achatsValides,
      achats_non_valides: stats.achatsNonValides,
      menages: parse.menages,
      erreurs: parse.erreurs,
    };
  }

  async listerMenages(): Promise<Beneficiaire[]> {
    return this.beneficiaireRepository.find({
      order: { date_creation: 'DESC' },
    });
  }
}
