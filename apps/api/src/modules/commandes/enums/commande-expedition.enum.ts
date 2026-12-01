import { StatutStock } from '../../products/entities/produit.entity';
import { StatutCodeQr } from '../../qr/entities/code-qr.entity';

/**
 * Statuts normalisés d'une commande synchronisée avec Dolibarr (Tâche 2.1).
 * Codes associés : 1 = Validée, 2 = Expédition en cours, 3 = Délivrée.
 */
export enum StatutCommande {
  VALIDEE = 'validee',
  EN_COURS_EXPEDITION = 'en_cours_expedition',
  DELIVREE = 'delivree',
}

export const CODE_STATUT_COMMANDE: Record<1 | 2 | 3, StatutCommande> = {
  1: StatutCommande.VALIDEE,
  2: StatutCommande.EN_COURS_EXPEDITION,
  3: StatutCommande.DELIVREE,
};

export const STATUT_COMMANDE_VERS_CODE: Record<StatutCommande, 1 | 2 | 3> = {
  [StatutCommande.VALIDEE]: 1,
  [StatutCommande.EN_COURS_EXPEDITION]: 2,
  [StatutCommande.DELIVREE]: 3,
};

/**
 * Étapes du flux d'expédition mobile (Agent terrain PHAOS).
 */
export enum EtapeExpedition {
  DEBUT_EXPEDITION = 'debut_expedition',
  LIVRAISON = 'livraison',
}

/**
 * Statut opérationnel d'une expédition dans SYSTEME PHAOS.
 */
export enum StatutExpedition {
  EN_COURS = 'en_cours',
  LIVRE = 'livre',
  BLOQUE = 'bloque',
}

/** Valeur normalisée du statut réservé pour Produit et CodeQR lors d'une commande validée. */
export const STATUT_RESERVE = 'reserve' as const;

export { StatutStock, StatutCodeQr };
