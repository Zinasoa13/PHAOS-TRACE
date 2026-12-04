/**
 * Types d'authentification partagés.
 *
 * Ce fichier ne dépend d'aucun store ni service : il peut être importé par
 * auth.store, auth.service et api-client sans créer de cycle d'importation.
 */
export interface MobileUserProfile {
  id: string;
  username: string;
  nom_utilisateur?: string;
  email: string;
  firstName?: string;
  lastName?: string;
  phoneNumber?: string;
  subRole?: string;
  sous_role?: string;
  dolibarrTiersId?: string;
  dolibarr_tiers_id?: string;
  isActive?: boolean;
  est_actif?: boolean;
  agentType?: string;
  role: {
    id: string;
    name: string;
    label?: string;
  };
  organization?: {
    id: string;
    name: string;
    code?: string;
    type?: string;
  } | null;
  permissions?: string[];
}
