import { authenticatedFetch, readApiError } from './api-client';
/**
 * Service d'appel API pour la gestion des utilisateurs.
 * Communique avec le backend PHAOS TRACE (NestJS).
 */

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** Définit les en-têtes métier; authenticatedFetch ajoute le JWT en mémoire. */
function getAuthHeaders(): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'x-channel': 'WEB',
  };
}

// ─── Types ───────────────────────────────────────────────────────────────────

export type AgentType = 'INTERNE' | 'DISTRIBUTEUR';

export type StatutValidationCompte = 'EN_ATTENTE' | 'VALIDE' | 'REJETE';

export interface CreateUserPayload {
  nom_utilisateur?: string;
  email?: string;
  prenom: string;
  prenoms?: string;
  nom: string;
  id_role?: string;
  role?: string;
  telephone?: string;
  code_pin?: string;
  adresse?: string;
  sous_role?: string;
  id_organisation?: string | null;
  /** Projets portés par un compte Ministère/Bailleur. */
  projet_ids?: string[];
  lot_produit_id?: string;
  type_agent?: AgentType;
  dolibarr_tiers_id?: string;
  // Synchronisation Dolibarr
  nom_tiers?: string;
  type_client?: string;
  code_postal?: string;
  ville?: string;
  email_tiers?: string;
  telephone_tiers?: string;
}

/** Contrat strict de création d'un Agent terrain par le Superadmin. */
export interface CreateAgentTerrainPayload {
  role: 'AGENT_TERRAIN';
  nom: string;
  prenoms: string;
  telephone: string;
  /** Code PIN numérique à exactement 4 chiffres. */
  code_pin: string;
}

export interface UtilisateurDto {
  id: string;
  nom_utilisateur: string;
  email: string;
  prenom: string;
  prenoms?: string;
  nom: string;
  telephone: string | null;
  adresse: string | null;
  est_actif: boolean;
  est_suspendu: boolean;
  sous_role: string | null;
  date_creation: string;
  date_mise_a_jour: string;
  dolibarr_tiers_id: string | null;
  id_role: string;
  id_organisation: string | null;
  type_agent: AgentType | null;
  /** Projets portés (comptes Ministère/Bailleur). */
  projet_ids?: string[];
  /** Union des régions des projets portés. */
  regions?: string[];
  /** Statut de validation Superadmin du compte institutionnel. */
  statut_validation?: StatutValidationCompte;
  /** Superadmin ayant validé ou rejeté le compte. */
  valide_par?: string | null;
  /** Date ISO de la dernière décision de validation. */
  date_validation?: string | null;
  /** Motif renseigné en cas de rejet. */
  motif_rejet?: string | null;
  role: { id: string; nom: string; libelle: string } | null;
  organisation: {
    id: string;
    nom: string;
    type?: string;
    code?: string;
  } | null;
}

export interface CreateUserResponse {
  success: boolean;
  message: string;
  data: {
    utilisateur: UtilisateurDto;
    mot_de_passe_temporaire: string;
  };
}

export interface CreateAgentTerrainResponse {
  success: boolean;
  message: string;
  data: {
    utilisateur: UtilisateurDto;
  };
}

export interface ListUsersResponse {
  success: boolean;
  data: UtilisateurDto[];
}

/** Supprime les champs vides (`""`, `null`, `undefined`) avant envoi à l'API. */
export function nettoyerPayload<T extends Record<string, unknown>>(payload: T): Partial<T> {
  const propre: Record<string, unknown> = {};
  for (const [cle, valeur] of Object.entries(payload)) {
    if (valeur === undefined || valeur === null) continue;
    if (typeof valeur === 'string') {
      const texte = valeur.trim();
      if (texte) propre[cle] = texte;
      continue;
    }
    if (typeof valeur === 'object' && !Array.isArray(valeur)) {
      const imbrique = nettoyerPayload(valeur as Record<string, unknown>);
      if (Object.keys(imbrique).length > 0) propre[cle] = imbrique;
      continue;
    }
    propre[cle] = valeur;
  }
  return propre as Partial<T>;
}

// ─── API Calls ───────────────────────────────────────────────────────────────

/**
 * Crée un compte utilisateur (Superadmin uniquement).
 * Retourne l'utilisateur créé + le mot de passe temporaire en clair (une seule fois).
 * Les erreurs HTTP (400, 409…) portent le `body.message` exact de l'API.
 */
export async function createUser(payload: CreateUserPayload): Promise<CreateUserResponse> {
  const res = await authenticatedFetch(`${API_BASE}/api/v1/auth/users`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(nettoyerPayload(payload as unknown as Record<string, unknown>)),
  });

  if (!res.ok) throw await readApiError(res);
  return res.json() as Promise<CreateUserResponse>;
}

/**
 * Crée un Agent terrain (AGENT_TERRAIN) via le contrat français dédié.
 * Aucune synchronisation Dolibarr n'est déclenchée côté API.
 */
export async function createAgentTerrain(
  payload: CreateAgentTerrainPayload,
): Promise<CreateAgentTerrainResponse> {
  const res = await authenticatedFetch(`${API_BASE}/api/v1/users/agents-terrain`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(nettoyerPayload(payload as unknown as Record<string, unknown>)),
  });

  if (!res.ok) throw await readApiError(res);
  return res.json() as Promise<CreateAgentTerrainResponse>;
}

/**
 * Récupère la liste de tous les utilisateurs.
 */
export async function listUsers(idOrganisation?: string): Promise<ListUsersResponse> {
  const params = idOrganisation ? `?id_organisation=${encodeURIComponent(idOrganisation)}` : '';
  const res = await authenticatedFetch(`${API_BASE}/api/v1/users${params}`, {
    method: 'GET',
    headers: getAuthHeaders(),
  });

  if (!res.ok) throw await readApiError(res);
  return res.json() as Promise<ListUsersResponse>;
}

/**
 * Récupère la liste des rôles disponibles.
 */
export async function listRoles(): Promise<{ id: string; nom: string; libelle: string }[]> {
  const res = await authenticatedFetch(`${API_BASE}/api/v1/roles`, {
    method: 'GET',
    headers: getAuthHeaders(),
  });

  if (!res.ok) throw await readApiError(res);
  const body = await res.json();
  return body.data ?? [];
}

/**
 * Décision finale du Superadmin sur un compte Ministère/Bailleur.
 * Le statut est conservé côté API dans le profil de l'organisation.
 */
export async function validerCompteInstitutionnel(
  organizationId: string,
  statut: StatutValidationCompte,
  motif?: string,
): Promise<void> {
  const res = await authenticatedFetch(
    `${API_BASE}/api/v1/organizations/${encodeURIComponent(organizationId)}/validation`,
    {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(nettoyerPayload({ statut, motif })),
    },
  );

  if (!res.ok) throw await readApiError(res);
}

export interface BulkPasswordAccountResult {
  id_utilisateur: string;
  id_organisation: string | null;
  nom_organisation: string;
  type: 'BAILLEUR' | 'MINISTERE';
  email: string;
  nom_utilisateur: string;
  mot_de_passe_genere: string;
  dolibarr_tiers_id: string | null;
  email_envoye: boolean;
  erreur_email?: string;
}

export interface BulkInstitutionalPasswordResult {
  total: number;
  succes_generation: number;
  succes_envoi_email: number;
  echecs_envoi_email: number;
  resultats: BulkPasswordAccountResult[];
}

export async function generateInstitutionalPasswordsBulk(
  type: 'ALL' | 'BAILLEUR' | 'MINISTERE' = 'ALL',
): Promise<BulkInstitutionalPasswordResult> {
  const res = await authenticatedFetch(
    `${API_BASE}/api/v1/users/institutions/generate-passwords`,
    {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ type }),
    },
  );
  if (!res.ok) throw await readApiError(res);
  const body = (await res.json()) as { data: BulkInstitutionalPasswordResult };
  return body.data;
}

export async function deleteImportedInstitutionalUsers(): Promise<{
  organisations_supprimees: number;
  utilisateurs_supprimes: number;
}> {
  const res = await authenticatedFetch(
    `${API_BASE}/api/v1/users/institutions/imported`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    },
  );
  if (!res.ok) throw await readApiError(res);
  const body = (await res.json()) as {
    data: { organisations_supprimees: number; utilisateurs_supprimes: number };
  };
  return body.data;
}
