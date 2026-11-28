/**
 * DTO représentant un produit normalisé extrait d'une ligne Excel valide.
 * Tous les champs correspondent aux colonnes attendues dans le classeur.
 */
export class ProduitParseDto {
  /** Identifiant métier du produit (optionnel : dérivé du numéro de série si absent) */
  id_produit?: string;

  /** Code court de l'entreprise (optionnel : fourni par le contexte d'import) */
  entreprise?: string;

  /** Numéro de série unique du produit (obligatoire) */
  numero_serie!: string;

  /** Modèle du produit (obligatoire) */
  modele!: string;

  /** Combustible utilisé (obligatoire) */
  combustible!: string;

  /** Catégorie du produit (obligatoire) */
  categorie!: string;

  /** Matériau de fabrication (optionnel) */
  materiau?: string;

  /** Prix indicatif HT (optionnel) */
  prix_indicatif?: number;

  /** Masse en kg (flottant, séparateur virgule ou point accepté) */
  masse?: number;

  /** Rendement en % (flottant) */
  rendement?: number;

  /** Économie de combustible en % ou litres (flottant) */
  economie_combustible?: number;

  /** Dimensions brutes sous forme de chaîne (ex. "30x40x50 cm") */
  dimensions?: string;

  /** Chambre de combustion (optionnel) */
  chambre_combustion?: string;

  /** Épaisseur de l'insert (mm) */
  epaisseur_insert?: number;

  /** Épaisseur de la coque (mm) */
  epaisseur_coque?: number;

  /** Hauteur de pose de la marmite (mm) */
  hauteur_pose_marmite?: number;

  /** Durée de vie estimée (optionnel) */
  duree_vie?: string;

  /** Nombre d'unités (optionnel, défaut 1) */
  unites?: number;

  /** Référence du lot de provenance (optionnel) */
  reference_lot?: string;

  /** Numéro de ligne d'origine dans le classeur (1-based, en-tête exclus) */
  numero_ligne!: number;
}
