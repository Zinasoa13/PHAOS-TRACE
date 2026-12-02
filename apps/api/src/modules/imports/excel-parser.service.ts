import { Injectable, Logger } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { Readable } from 'stream';
import { ProduitParseDto } from './dto/produit-parse.dto';
import { ErreurParseDto } from './dto/erreur-parse.dto';
import { ResultatParseDto } from './dto/resultat-parse.dto';
import {
  MenageParseDto,
  ResultatParseMenagesDto,
  normaliserStatutAchatExcel,
} from './dto/import-excel-menage.dto';

// ---------------------------------------------------------------------------
// Mapping tolérant : alias de colonnes → nom de champ interne
// ---------------------------------------------------------------------------

/**
 * Table de correspondance entre les variantes d'intitulés de colonnes
 * (après normalisation) et le nom de champ interne attendu.
 *
 * La normalisation applique : minuscules, suppression des accents,
 * remplacement des espaces/tirets multiples par un seul underscore.
 */
const COLUMN_ALIASES: Record<string, string> = {
  // id_produit
  id_produit: 'id_produit',
  identifiant_produit: 'id_produit',
  code_produit: 'id_produit',
  product_id: 'id_produit',

  // entreprise
  entreprise: 'entreprise',
  company: 'entreprise',
  organisation: 'entreprise',
  organization: 'entreprise',
  code_entreprise: 'entreprise',

  // numero_serie
  numero_serie: 'numero_serie',
  numeroserie: 'numero_serie',
  num_serie: 'numero_serie',
  serial: 'numero_serie',
  serial_number: 'numero_serie',
  sn: 'numero_serie',
  no_serie: 'numero_serie',
  noserie: 'numero_serie',

  // modele
  modele: 'modele',
  model: 'modele',
  reference: 'modele',
  ref: 'modele',
  designation: 'modele',
  nom_produit: 'modele',
  nomproduit: 'modele',

  // combustible
  combustible: 'combustible',
  fuel: 'combustible',
  carburant: 'combustible',
  type_combustible: 'combustible',
  typecombustible: 'combustible',

  // categorie
  categorie: 'categorie',
  category: 'categorie',
  type: 'categorie',
  famille: 'categorie',
  type_produit: 'categorie',

  // materiau
  materiau: 'materiau',
  material: 'materiau',
  matiere: 'materiau',
  composition: 'materiau',

  // prix_indicatif
  prix_indicatif: 'prix_indicatif',
  prix: 'prix_indicatif',
  price: 'prix_indicatif',
  cout: 'prix_indicatif',
  tarif: 'prix_indicatif',
  prix_ht: 'prix_indicatif',

  // masse
  masse: 'masse',
  poids: 'masse',
  weight: 'masse',
  mass: 'masse',
  poids_kg: 'masse',

  // rendement
  rendement: 'rendement',
  efficiency: 'rendement',
  taux_rendement: 'rendement',
  tauxrendement: 'rendement',
  performance: 'rendement',

  // economie_combustible
  economie_combustible: 'economie_combustible',
  economieCombustible: 'economie_combustible',
  economie: 'economie_combustible',
  economy: 'economie_combustible',
  fuel_saving: 'economie_combustible',
  saving: 'economie_combustible',

  // dimensions
  dimensions: 'dimensions',
  dimension: 'dimensions',
  cotes: 'dimensions',
  taille: 'dimensions',
  size: 'dimensions',
  lxlxh: 'dimensions',

  // chambre_combustion
  chambre_combustion: 'chambre_combustion',
  chambre_de_combustion: 'chambre_combustion',
  chambre: 'chambre_combustion',
  combustion_chamber: 'chambre_combustion',

  // epaisseur_insert
  epaisseur_insert: 'epaisseur_insert',
  epaisseur_de_l_insert: 'epaisseur_insert',
  epaisseur_de_linsert: 'epaisseur_insert',
  insert_thickness: 'epaisseur_insert',

  // epaisseur_coque
  epaisseur_coque: 'epaisseur_coque',
  epaisseur_de_la_coque: 'epaisseur_coque',
  epaisseur_de_la_coque_metallique: 'epaisseur_coque',
  shell_thickness: 'epaisseur_coque',

  // hauteur_pose_marmite
  hauteur_pose_marmite: 'hauteur_pose_marmite',
  hauteur_marmite: 'hauteur_pose_marmite',
  hauteur_de_pose_marmite: 'hauteur_pose_marmite',
  pot_height: 'hauteur_pose_marmite',

  // duree_vie
  duree_vie: 'duree_vie',
  duree_de_vie: 'duree_vie',
  lifespan: 'duree_vie',
  life_duration: 'duree_vie',

  // unites
  unites: 'unites',
  unite: 'unites',
  quantite: 'unites',
  quantity: 'unites',
  qty: 'unites',

  // reference_lot
  reference_lot: 'reference_lot',
  ref_lot: 'reference_lot',
  lot: 'reference_lot',
  batch: 'reference_lot',
  no_lot: 'reference_lot',
  num_lot: 'reference_lot',
};

/** Champs obligatoires dans chaque ligne de produit */
const CHAMPS_OBLIGATOIRES: (keyof ProduitParseDto)[] = [
  'numero_serie',
  'modele',
  'combustible',
  'categorie',
];

const MENAGE_COLUMN_ALIASES: Record<string, string> = {
  nom: 'nom',
  name: 'nom',
  beneficiaire: 'nom',
  nom_beneficiaire: 'nom',
  chef_menage: 'nom',

  entreprise: 'entreprise',
  company: 'entreprise',
  organisation: 'entreprise',
  organization: 'entreprise',
  code_entreprise: 'entreprise',

  telephone: 'telephone',
  tel: 'telephone',
  phone: 'telephone',
  numero_telephone: 'telephone',
  contact: 'telephone',

  village: 'village',
  localite: 'village',
  fokontany: 'village',
  commune: 'village',

  region: 'region',
  province: 'region',
  zone: 'region',

  menage: 'menage',
  foyer: 'menage',
  code_menage: 'menage',
  reference_menage: 'menage',
  household: 'menage',

  achat: 'achat',
  statut_achat: 'achat',
  achat_valide: 'achat',
  achat_validee: 'achat',
  validation_achat: 'achat',
  purchase: 'achat',
};

/** Champs numériques flottants à convertir */
const CHAMPS_NUMERIQUES: (keyof ProduitParseDto)[] = [
  'masse',
  'rendement',
  'economie_combustible',
  'prix_indicatif',
  'epaisseur_insert',
  'epaisseur_coque',
  'hauteur_pose_marmite',
  'unites',
];

@Injectable()
export class ExcelParserService {
  private readonly logger = new Logger(ExcelParserService.name);

  // ---------------------------------------------------------------------------
  // Méthodes publiques
  // ---------------------------------------------------------------------------

  private async chargerPremiereFeuille(
    buffer: Buffer,
  ): Promise<ExcelJS.Worksheet | null> {
    const workbook = new ExcelJS.Workbook();
    const isCSV = this.detecterCSV(buffer);

    if (isCSV) {
      const bufferStream = this.bufferToStream(buffer);
      await workbook.csv.read(bufferStream);
    } else {
      const ab = buffer.buffer.slice(
        buffer.byteOffset,
        buffer.byteOffset + buffer.byteLength,
      ) as ArrayBuffer;
      await workbook.xlsx.load(ab);
    }

    return workbook.worksheets[0] ?? null;
  }

  /**
   * Point d'entrée principal.
   * Charge le buffer via ExcelJS, normalise les colonnes de la première feuille
   * et retourne les produits valides + les lignes en erreur.
   *
   * @param buffer Buffer binaire du fichier Excel ou CSV.
   */
  async mapperColonnes(buffer: Buffer): Promise<ResultatParseDto> {
    const feuille = await this.chargerPremiereFeuille(buffer);
    if (!feuille) {
      this.logger.warn('Le classeur ne contient aucune feuille de calcul.');
      return this.viderResultat();
    }

    this.logger.log(
      `Parsing de la feuille "${feuille.name}" — ${feuille.rowCount} ligne(s) détectée(s)`,
    );

    // Lecture de la ligne d'en-tête (ligne 1)
    const mapColonnes = this.extraireMapColonnes(feuille);

    if (Object.keys(mapColonnes).length === 0) {
      this.logger.warn('Aucune colonne reconnue dans la feuille.');
      return this.viderResultat();
    }

    const produits: ProduitParseDto[] = [];
    const erreurs: ErreurParseDto[] = [];

    // Itération sur les lignes de données (à partir de la ligne 2)
    feuille.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return; // Ignorer l'en-tête

      const donneesBrutes = this.extraireDonneesBrutes(row, mapColonnes);
      const { produit, champsEnErreur } = this.validerEtNormaliser(
        donneesBrutes,
        rowNumber - 1, // numéro relatif aux données (hors en-tête)
      );

      if (champsEnErreur.length === 0 && produit) {
        produits.push(produit);
      } else {
        const erreur = new ErreurParseDto();
        erreur.numero_ligne = rowNumber - 1;
        erreur.donnees_brutes = donneesBrutes;
        erreur.erreurs = champsEnErreur;
        erreurs.push(erreur);
      }
    });

    const totalLignes = produits.length + erreurs.length;
    this.logger.log(
      `Parsing terminé : ${produits.length} ligne(s) valide(s), ` +
        `${erreurs.length} rejetée(s) sur ${totalLignes} ligne(s) de données.`,
    );

    const resultat = new ResultatParseDto();
    resultat.produits = produits;
    resultat.erreurs = erreurs;
    resultat.total_lignes = totalLignes;
    resultat.lignes_valides = produits.length;
    resultat.lignes_invalides = erreurs.length;

    return resultat;
  }

  // ---------------------------------------------------------------------------
  // Méthodes privées — normalisation
  // ---------------------------------------------------------------------------

  /**
   * Normalise un intitulé de colonne :
   *  - minuscules
   *  - suppression des accents (NFD + suppression des diacritiques)
   *  - remplacement des espaces, tirets et caractères spéciaux par "_"
   *  - suppression des underscores en début/fin
   */
  private normaliserNomColonne(valeur: string): string {
    return valeur
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // supprime les diacritiques
      .toLowerCase()
      .replace(/[\s\-/()[\].]+/g, '_') // espace, tiret → underscore
      .replace(/_+/g, '_')             // underscore multiples → un seul
      .replace(/^_|_$/g, '');          // supprime en début/fin
  }

  /**
   * Résout un nom de colonne normalisé vers un champ interne via COLUMN_ALIASES.
   * Retourne null si non reconnu.
   */
  private resoudreChamp(nomNormalise: string): string | null {
    return COLUMN_ALIASES[nomNormalise] ?? null;
  }

  /**
   * Lit la première ligne du worksheet et construit une map :
   *   index de colonne (1-based) → nom de champ interne
   */
  private extraireMapColonnes(
    feuille: ExcelJS.Worksheet,
    aliases: Record<string, string> = COLUMN_ALIASES,
  ): Record<number, string> {
    const map: Record<number, string> = {};
    const headerRow = feuille.getRow(1);

    headerRow.eachCell({ includeEmpty: false }, (cell, colIndex) => {
      const texte = String(cell.value ?? '').trim();
      if (!texte) return;

      const normalise = this.normaliserNomColonne(texte);
      const champ = aliases[normalise] ?? null;

      if (champ) {
        map[colIndex] = champ;
        this.logger.debug(
          `Colonne ${colIndex} : "${texte}" → "${champ}"`,
        );
      } else {
        this.logger.debug(
          `Colonne ${colIndex} : "${texte}" (normalisée : "${normalise}") → non reconnue, ignorée`,
        );
      }
    });

    return map;
  }

  /**
   * Tâche 1.3 — Parse et normalise les 7 colonnes Excel dédiées aux ménages :
   * Nom, Entreprise, Téléphone, Village, Région, Ménage, Achat (validée / non -validée).
   */
  async mapperColonnesMenages(buffer: Buffer): Promise<ResultatParseMenagesDto> {
    const feuille = await this.chargerPremiereFeuille(buffer);
    if (!feuille) {
      return {
        total_lignes: 0,
        lignes_valides: 0,
        lignes_invalides: 0,
        menages: [],
        erreurs: [],
      };
    }

    const mapColonnes = this.extraireMapColonnes(feuille, MENAGE_COLUMN_ALIASES);
    if (Object.keys(mapColonnes).length === 0) {
      return {
        total_lignes: 0,
        lignes_valides: 0,
        lignes_invalides: 0,
        menages: [],
        erreurs: [],
      };
    }

    const menages: MenageParseDto[] = [];
    const erreurs: ErreurParseDto[] = [];

    feuille.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return;

      const brutes = this.extraireDonneesBrutes(row, mapColonnes);
      const ligne = rowNumber - 1;
      const champsEnErreur: string[] = [];

      const nom = String(brutes.nom ?? '').trim();
      const entreprise = String(brutes.entreprise ?? '').trim();
      const telephone = String(brutes.telephone ?? '').trim() || undefined;
      const village = String(brutes.village ?? '').trim();
      const region = String(brutes.region ?? '').trim();
      const menage = String(brutes.menage ?? '').trim();
      const achatNormalise = normaliserStatutAchatExcel(brutes.achat);

      if (!nom) champsEnErreur.push('nom');
      if (!entreprise) champsEnErreur.push('entreprise');
      if (!village) champsEnErreur.push('village');
      if (!region) champsEnErreur.push('region');
      if (!menage) champsEnErreur.push('menage');
      if (!achatNormalise) champsEnErreur.push('achat');

      if (champsEnErreur.length > 0 || !achatNormalise) {
        erreurs.push({
          numero_ligne: ligne,
          donnees_brutes: brutes,
          erreurs: champsEnErreur.map(
            (champ) =>
              `Champ "${champ}" manquant ou invalide (ligne ${ligne}).`,
          ),
        });
        return;
      }

      menages.push({
        ligne,
        nom,
        entreprise,
        telephone,
        village,
        region,
        menage,
        achat_validee: achatNormalise.achat_validee,
        statut_achat: achatNormalise.statut_achat,
      });
    });

    return {
      total_lignes: menages.length + erreurs.length,
      lignes_valides: menages.length,
      lignes_invalides: erreurs.length,
      menages,
      erreurs,
    };
  }

  /**
   * Extrait les valeurs brutes d'une ligne en utilisant la map des colonnes.
   */
  private extraireDonneesBrutes(
    row: ExcelJS.Row,
    mapColonnes: Record<number, string>,
  ): Record<string, unknown> {
    const donnees: Record<string, unknown> = {};

    row.eachCell({ includeEmpty: true }, (cell, colIndex) => {
      const champ = mapColonnes[colIndex];
      if (!champ) return;

      // Extraction de la valeur brute
      let valeur: unknown = cell.value;

      // ExcelJS peut retourner des objets richText ou formula
      if (valeur !== null && typeof valeur === 'object') {
        if ('result' in (valeur as object)) {
          // Résultat de formule
          valeur = (valeur as { result: unknown }).result;
        } else if ('richText' in (valeur as object)) {
          // Texte enrichi
          valeur = (valeur as { richText: { text: string }[] }).richText
            .map((rt) => rt.text)
            .join('');
        } else if (valeur instanceof Date) {
          valeur = valeur.toISOString();
        }
      }

      donnees[champ] = valeur;
    });

    return donnees;
  }

  /**
   * Convertit une chaîne ou un nombre en flottant.
   * Gère les séparateurs décimaux virgule (,) et point (.).
   * Retourne null si la conversion échoue.
   */
  private convertirFlottant(valeur: unknown): number | null {
    if (valeur === null || valeur === undefined || valeur === '') return null;
    if (typeof valeur === 'number') return isNaN(valeur) ? null : valeur;

    const str = String(valeur)
      .trim()
      .replace(/\s/g, '')  // supprime les espaces (séparateurs de milliers)
      .replace(',', '.');  // virgule → point

    const num = parseFloat(str);
    return isNaN(num) ? null : num;
  }

  /**
   * Valide et normalise les données brutes d'une ligne.
   * Retourne un ProduitParseDto si valide, ou la liste des erreurs.
   */
  private validerEtNormaliser(
    donnees: Record<string, unknown>,
    numeroLigne: number,
  ): { produit: ProduitParseDto | null; champsEnErreur: string[] } {
    const champsEnErreur: string[] = [];

    // Vérification des champs obligatoires
    for (const champ of CHAMPS_OBLIGATOIRES) {
      const valeur = donnees[champ];
      const estVide =
        valeur === null ||
        valeur === undefined ||
        String(valeur).trim() === '';

      if (estVide) {
        champsEnErreur.push(
          `Champ obligatoire manquant ou vide : "${champ}"`,
        );
      }
    }

    // Si des champs obligatoires manquent, on rejette la ligne
    if (champsEnErreur.length > 0) {
      return { produit: null, champsEnErreur };
    }

    // Conversion des champs numériques
    const erreursNumeriques: string[] = [];
    const valeursNumeriques: Partial<Record<string, number>> = {};

    for (const champ of CHAMPS_NUMERIQUES) {
      const valeur = donnees[champ];
      if (valeur === null || valeur === undefined || valeur === '') {
        // Champ numérique absent → facultatif, on ignore
        continue;
      }
      const nombre = this.convertirFlottant(valeur);
      if (nombre === null) {
        erreursNumeriques.push(
          `Valeur numérique invalide pour "${champ}" : "${valeur}"`,
        );
      } else {
        valeursNumeriques[champ] = nombre;
      }
    }

    if (erreursNumeriques.length > 0) {
      return { produit: null, champsEnErreur: erreursNumeriques };
    }

    // Construction du DTO normalisé
    const produit = new ProduitParseDto();
    produit.numero_ligne = numeroLigne;
    produit.numero_serie = String(donnees['numero_serie'] ?? '').trim();
    produit.modele = String(donnees['modele'] ?? '').trim();
    produit.combustible = String(donnees['combustible'] ?? '').trim();
    produit.categorie = String(donnees['categorie'] ?? '').trim();

    if (donnees['id_produit'] !== undefined && donnees['id_produit'] !== null) {
      produit.id_produit = String(donnees['id_produit']).trim() || undefined;
    }
    if (donnees['entreprise'] !== undefined && donnees['entreprise'] !== null) {
      produit.entreprise = String(donnees['entreprise']).trim() || undefined;
    }
    if (donnees['materiau'] !== undefined && donnees['materiau'] !== null) {
      produit.materiau = String(donnees['materiau']).trim() || undefined;
    }
    if (donnees['dimensions'] !== undefined && donnees['dimensions'] !== null) {
      produit.dimensions = String(donnees['dimensions']).trim() || undefined;
    }
    if (donnees['chambre_combustion'] !== undefined && donnees['chambre_combustion'] !== null) {
      produit.chambre_combustion = String(donnees['chambre_combustion']).trim() || undefined;
    }
    if (donnees['duree_vie'] !== undefined && donnees['duree_vie'] !== null) {
      produit.duree_vie = String(donnees['duree_vie']).trim() || undefined;
    }
    if (donnees['reference_lot'] !== undefined && donnees['reference_lot'] !== null) {
      produit.reference_lot = String(donnees['reference_lot']).trim() || undefined;
    }

    produit.masse = valeursNumeriques['masse'];
    produit.rendement = valeursNumeriques['rendement'];
    produit.economie_combustible = valeursNumeriques['economie_combustible'];
    produit.prix_indicatif = valeursNumeriques['prix_indicatif'];
    produit.epaisseur_insert = valeursNumeriques['epaisseur_insert'];
    produit.epaisseur_coque = valeursNumeriques['epaisseur_coque'];
    produit.hauteur_pose_marmite = valeursNumeriques['hauteur_pose_marmite'];
    produit.unites = valeursNumeriques['unites'] ?? 1;

    return { produit, champsEnErreur: [] };
  }

  // ---------------------------------------------------------------------------
  // Méthodes utilitaires
  // ---------------------------------------------------------------------------

  /** Détecte si le buffer est un CSV (absence de signature XLSX/XLS) */
  private detecterCSV(buffer: Buffer): boolean {
    // Signature XLSX : PK (0x50 0x4B)
    if (buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
      return false;
    }
    // Signature XLS (OLE2 Compound) : D0 CF 11 E0
    if (
      buffer.length >= 4 &&
      buffer[0] === 0xd0 &&
      buffer[1] === 0xcf &&
      buffer[2] === 0x11 &&
      buffer[3] === 0xe0
    ) {
      return false;
    }
    return true;
  }

  /** Convertit un Buffer en Readable stream (nécessaire pour csv.read) */
  private bufferToStream(buffer: Buffer): Readable {
    const stream = new Readable();
    stream.push(buffer);
    stream.push(null);
    return stream;
  }

  /** Retourne un ResultatParseDto vide */
  private viderResultat(): ResultatParseDto {
    const r = new ResultatParseDto();
    r.produits = [];
    r.erreurs = [];
    r.total_lignes = 0;
    r.lignes_valides = 0;
    r.lignes_invalides = 0;
    return r;
  }
}
