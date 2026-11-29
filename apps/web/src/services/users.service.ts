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

export type AgentType = 'INTERNAL' | 'RESELLER' | 'DISTRIBUTOR';

export interface CreateUserPayload {
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  roleId: string;
  phoneNumber?: string;
  address?: string;
  subRole?: string;
  organizationId?: string;
  agentType?: AgentType;
  dolibarrTiersId?: string;
  // Synchronisation Dolibarr
  nomTiers?: string;
  typeClient?: string;
  adresse?: string;
  codePostal?: string;
  ville?: string;
  emailTiers?: string;
  phoneTiers?: string;
}

export interface UtilisateurDto {
  id: string;
  username: string;
  email: string;
  firstName?: string;
  lastName?: string;
  phoneNumber?: string;
  address?: string;
  isActive: boolean;
  isSuspended?: boolean;
  subRole?: string;
  createdAt?: string;
  dolibarrTiersId?: string;
  role?: { id: string; name: string };
  organization?: { id: string; name: string };
}

export interface CreateUserResponse {
  success: boolean;
  message: string;
  data: {
    utilisateur: UtilisateurDto;
    mot_de_passe_temporaire: string;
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
 * Récupère la liste de tous les utilisateurs.
 */
export async function listUsers(organizationId?: string): Promise<ListUsersResponse> {
  const params = organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : '';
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
export async function listRoles(): Promise<{ id: string; name: string }[]> {
  const res = await authenticatedFetch(`${API_BASE}/api/v1/roles`, {
    method: 'GET',
    headers: getAuthHeaders(),
  });

  if (!res.ok) return [];
  const body = await res.json();
  return body.data ?? [];
}
