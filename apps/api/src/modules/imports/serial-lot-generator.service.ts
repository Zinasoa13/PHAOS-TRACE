import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, FindOptionsWhere } from 'typeorm';
import * as crypto from 'crypto';
import { LotProduit } from '../products/entities/lot-produit.entity';
import { Produit } from '../products/entities/produit.entity';
import { ProduitParseDto } from './dto/produit-parse.dto';

// ---------------------------------------------------------------------------
// Types internes
// ---------------------------------------------------------------------------

/** Produit enrichi avec numero_serie, lot_produit_id et reference_lot */
export interface ProduitEnrichi extends ProduitParseDto {
  numero_serie_genere: string;
  lot_produit_id: string;
  reference_lot_generee: string;
}

/** Résultat de l'enrichissement d'un lot de produits */
export interface ResultatEnrichissement {
  produits: ProduitEnrichi[];
  lots_crees: number;
  lots_reutilises: number;
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

@Injectable()
export class SerialLotGeneratorService {
  private readonly logger = new Logger(SerialLotGeneratorService.name);

  constructor(
    @InjectRepository(LotProduit)
    private readonly lotProduitRepository: Repository<LotProduit>,
    @InjectRepository(Produit)
    private readonly produitRepository: Repository<Produit>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  // ---------------------------------------------------------------------------
  // API publique
  // ---------------------------------------------------------------------------

  /**
   * Enrichit une collection de produits parsés (Tâche 2.3) en leur attribuant :
   *  - un numéro de série unique au format PHS-{ANNEE}-{CODE_ENT}-{SEQ_6}
   *  - un code de lot (LOT-{ANNEE}-{CODE_ENT}-{SEQ_3}) basé sur la signature technique
   *
   * L'allocation des séquences est atomique côté PostgreSQL (pas de collision possible).
   *
   * @param produits        Lignes normalisées issues de ExcelParserService.
   * @param codeEntreprise  Code court de l'entreprise (ex: "FBA"), 2–10 majuscules.
   * @param idEntreprise    UUID de l'entreprise propriétaire (facultatif).
   */
  async enrichirProduits(
    produits: ProduitParseDto[],
    codeEntreprise: string,
    idEntreprise?: string,
  ): Promise<ResultatEnrichissement> {
    if (produits.length === 0) {
      return { produits: [], lots_crees: 0, lots_reutilises: 0 };
    }

    const annee = new Date().getFullYear();
    const codeEnt = this.normaliserCodeEntreprise(codeEntreprise);

    this.logger.log(
      `Enrichissement de ${produits.length} produit(s) — ` +
        `entreprise="${codeEnt}", année=${annee}`,
    );

    // 1. Regrouper les produits par signature technique
    const groupesParSignature = this.grouperParSignature(produits);
    const nbGroupes = Object.keys(groupesParSignature).length;

    // 2. Pour chaque groupe : créer ou récupérer un LotProduit
    const mapSignatureVersLot: Record<string, LotProduit> = {};
    let lotsCrees = 0;
    let lotsReutilises = 0;

    for (const [signature, _lignes] of Object.entries(groupesParSignature)) {
      const { lot, estNouveau } = await this.obtenirOuCreerLotProduit(
        signature,
        codeEnt,
        annee,
        idEntreprise,
      );
      mapSignatureVersLot[signature] = lot;
      if (estNouveau) {
        lotsCrees++;
      } else {
        lotsReutilises++;
      }
    }

    this.logger.log(
      `${nbGroupes} groupe(s) de signature : ` +
        `${lotsCrees} lot(s) créé(s), ${lotsReutilises} réutilisé(s)`,
    );

    // 3. Réserver un bloc de N séquences atomiquement
    const sequences = await this.reserverSequences(produits.length);

    // 4. Assembler les produits enrichis
    const produitsEnrichis: ProduitEnrichi[] = [];
    let seqIndex = 0;

    for (const produit of produits) {
      const signature = this.calculerSignature(produit);
      const lot = mapSignatureVersLot[signature];
      const seq = sequences[seqIndex++];

      const numeroSerie = this.formaterNumeroSerie(annee, codeEnt, seq);
      const referenceLot = lot.code_lot;

      produitsEnrichis.push({
        ...produit,
        numero_serie_genere: numeroSerie,
        lot_produit_id: lot.id,
        reference_lot_generee: referenceLot,
      });
    }

    this.logger.log(
      `Enrichissement terminé : ${produitsEnrichis.length} numéro(s) de série attribué(s)`,
    );

    return {
      produits: produitsEnrichis,
      lots_crees: lotsCrees,
      lots_reutilises: lotsReutilises,
    };
  }

  // ---------------------------------------------------------------------------
  // Génération de la signature technique
  // ---------------------------------------------------------------------------

  /**
   * Calcule la signature technique d'un produit à partir de ses
   * caractéristiques déterminantes : catégorie, modèle, combustible, dimensions.
   *
   * La signature est un hash SHA-256 (hex 64 chars) de la concaténation
   * normalisée (minuscules, espaces supprimés) de ces quatre champs.
   */
  calculerSignature(produit: ProduitParseDto): string {
    const elements = [
      produit.categorie ?? '',
      produit.modele ?? '',
      produit.combustible ?? '',
      produit.dimensions ?? '',
    ]
      .map((v) => v.toLowerCase().replace(/\s+/g, ''))
      .join('|');

    return crypto.createHash('sha256').update(elements).digest('hex');
  }

  // ---------------------------------------------------------------------------
  // Génération du code de lot
  // ---------------------------------------------------------------------------

  /**
   * Crée ou récupère un LotProduit pour une signature donnée.
   * Retourne le lot et un indicateur `estNouveau`.
   */
  async obtenirOuCreerLotProduit(
    signature: string,
    codeEntreprise: string,
    annee: number,
    idEntreprise?: string,
  ): Promise<{ lot: LotProduit; estNouveau: boolean }> {
    // Recherche d'un lot existant avec la même signature et la même entreprise
    const whereClause: FindOptionsWhere<LotProduit> = {
      signature_caracteristiques: signature,
    };
    if (idEntreprise) {
      whereClause.id_entreprise_ref = idEntreprise;
    }

    const lotExistant = await this.lotProduitRepository.findOne({
      where: whereClause,
    });

    if (lotExistant) {
      this.logger.debug(
        `Lot réutilisé : ${lotExistant.code_lot} (signature: ${signature.substring(0, 12)}...)`,
      );
      return { lot: lotExistant, estNouveau: false };
    }

    // Génération d'un nouveau code de lot via compteur atomique PostgreSQL
    const codeLot = await this.genererCodeLot(codeEntreprise, annee);

    const nouveauLot = this.lotProduitRepository.create({
      code_lot: codeLot,
      signature_caracteristiques: signature,
      id_entreprise_ref: idEntreprise,
    });

    const saved = await this.lotProduitRepository.save(nouveauLot);
    this.logger.log(`Nouveau lot créé : ${codeLot}`);
    return { lot: saved, estNouveau: true };
  }

  /**
   * Génère un code de lot séquentiel unique pour (annee, code_entreprise).
   * Utilise un UPSERT avec RETURNING pour garantir l'atomicité sans deadlock.
   * Format : LOT-{ANNEE}-{CODE_ENT}-{SEQ_3_CHIFFRES}
   * ex: LOT-2026-FBA-001
   */
  async genererCodeLot(
    codeEntreprise: string,
    annee: number,
  ): Promise<string> {
    const result: { compteur: number }[] = await this.dataSource.query(
      `
      INSERT INTO lot_compteurs (annee, code_entreprise, compteur)
      VALUES ($1, $2, 1)
      ON CONFLICT (annee, code_entreprise)
      DO UPDATE SET compteur = lot_compteurs.compteur + 1
      RETURNING compteur;
      `,
      [annee, codeEntreprise],
    );

    const seq = result[0].compteur;
    return `LOT-${annee}-${codeEntreprise}-${String(seq).padStart(3, '0')}`;
  }

  // ---------------------------------------------------------------------------
  // Réservation de séquences de numéros de série
  // ---------------------------------------------------------------------------

  /**
   * Réserve atomiquement N valeurs consécutives dans la séquence PostgreSQL
   * `phaos_numero_serie_seq`. Évite toute collision en cas d'import concurrent.
   *
   * @param count  Nombre de numéros de série à réserver.
   * @returns      Tableau de N entiers (valeurs de séquence brutes).
   */
  async reserverSequences(count: number): Promise<number[]> {
    if (count <= 0) return [];

    const rows: { val: string }[] = await this.dataSource.query(
      `SELECT nextval('phaos_numero_serie_seq') AS val
       FROM generate_series(1, $1)`,
      [count],
    );

    const sequences = rows.map((r) => parseInt(r.val, 10));

    this.logger.debug(
      `${count} séquence(s) réservée(s) : ` +
        `${sequences[0]} → ${sequences[sequences.length - 1]}`,
    );

    return sequences;
  }

  // ---------------------------------------------------------------------------
  // Formatage des identifiants
  // ---------------------------------------------------------------------------

  /**
   * Formate un numéro de série au standard PHAOS.
   * Format : PHS-{ANNEE}-{CODE_ENT}-{SEQ_6_CHIFFRES}
   * ex: PHS-2026-FBA-000042
   */
  formaterNumeroSerie(
    annee: number,
    codeEntreprise: string,
    sequence: number,
  ): string {
    return `PHS-${annee}-${codeEntreprise}-${String(sequence).padStart(6, '0')}`;
  }

  /**
   * Normalise le code entreprise : majuscules, suppression des caractères
   * non alphanumériques, troncature à 10 caractères.
   */
  normaliserCodeEntreprise(code: string): string {
    return (
      code
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .substring(0, 10) || 'PHAOS'
    );
  }

  // ---------------------------------------------------------------------------
  // Méthodes utilitaires privées
  // ---------------------------------------------------------------------------

  /**
   * Regroupe les produits par leur signature technique.
   * Retourne un objet { [signature]: ProduitParseDto[] }.
   */
  private grouperParSignature(
    produits: ProduitParseDto[],
  ): Record<string, ProduitParseDto[]> {
    const groupes: Record<string, ProduitParseDto[]> = {};
    for (const produit of produits) {
      const sig = this.calculerSignature(produit);
      if (!groupes[sig]) groupes[sig] = [];
      groupes[sig].push(produit);
    }
    return groupes;
  }
}
