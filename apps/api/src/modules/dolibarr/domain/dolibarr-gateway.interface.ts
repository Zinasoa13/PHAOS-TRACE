/**
 * Interface du gateway Dolibarr — Couche domain
 * Définit le contrat d'accès à l'API Dolibarr pour les tiers (thirdparties)
 */

/** Données minimales requises pour créer un tiers dans Dolibarr */
export interface CreateTiersDto {
  /** Raison sociale / nom du tiers */
  name: string;

  /** 1 = client, 2 = prospect, 0 = ni l'un ni l'autre */
  client: number;

  /** 1 = fournisseur, 0 = non fournisseur */
  fournisseur: number;

  /** Code client (optionnel, Dolibarr peut le générer) */
  code_client?: string;

  /** Adresse postale */
  address?: string;

  /** Code postal */
  zip?: string;

  /** Ville */
  town?: string;

  /** Code pays (ex: 134 pour Madagascar) */
  country_id?: number;

  /** Numéro de téléphone */
  phone?: string;

  /** Adresse email */
  email?: string;

  /** Champs additionnels libres */
  [key: string]: unknown;
}

/** Représentation simplifiée d'un tiers Dolibarr retourné par l'API */
export interface TiersDolibarr {
  /** Identifiant interne Dolibarr */
  id: string;

  /** Raison sociale */
  name: string;

  /** Code client */
  code_client: string;

  /** 1 = client, 0 = non */
  client: string;

  /** 1 = fournisseur, 0 = non */
  fournisseur: string;

  /** Adresse */
  address: string;

  /** Code postal */
  zip: string;

  /** Ville */
  town: string;

  /** Email */
  email: string;

  /** Téléphone */
  phone: string;

  /** Statut (1 = actif, 0 = inactif) */
  status: string;
}

/** Contrat du gateway Dolibarr pour les opérations sur les tiers */
export interface IDolibarrGateway {
  /**
   * Recherche des tiers par nom dans Dolibarr
   * @param nom - Nom ou raison sociale à rechercher
   * @returns Liste des tiers correspondants
   */
  rechercherTiers(nom: string): Promise<TiersDolibarr[]>;

  /**
   * Récupère un tiers par son identifiant Dolibarr
   * @param id - Identifiant du tiers
   * @returns Le tiers trouvé
   */
  getTiers(id: string): Promise<TiersDolibarr>;

  /**
   * Crée un nouveau tiers dans Dolibarr
   * @param data - Données du tiers à créer
   * @returns L'identifiant du tiers créé
   */
  creerTiers(data: CreateTiersDto): Promise<string>;

  /**
   * Synchronise un tiers : le recherche d'abord par nom,
   * le crée s'il n'existe pas, et retourne son identifiant
   * @param nom - Raison sociale
   * @param typeClient - Type de client (client, fournisseur, prospect)
   * @param details - Coordonnées et informations complémentaires
   * @returns L'identifiant du tiers Dolibarr
   */
  synchroniserTiers(
    nom: string,
    typeClient: string,
    details?: Partial<CreateTiersDto>,
  ): Promise<string>;
}

/** Token d'injection pour le gateway Dolibarr */
export const DOLIBARR_GATEWAY = Symbol('DOLIBARR_GATEWAY');
