import { authenticatedFetch } from './api-client';
/**
 * Service d'appel API pour la gestion des utilisateurs.
 * Communique avec le backend PHAOS TRACE (NestJS).
 */

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** Récupère le token JWT depuis le localStorage */
function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('access_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
  subRole?: string;
  organizationId?: string;
  agentType?: AgentType;
  dolibarrTiersId?: string;
  subRole?: string;
  createdAt?: string;
  isSuspended?: boolean;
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
  isActive: boolean;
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

// ─── API Calls ───────────────────────────────────────────────────────────────

/**
 * Crée un compte utilisateur (Superadmin uniquement).
 * Retourne l'utilisateur créé + le mot de passe temporaire en clair (une seule fois).
 */
export async function createUser(payload: CreateUserPayload): Promise<CreateUserResponse> {
  const res = await authenticatedFetch(`${API_BASE}/api/v1/auth/users`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ message: 'Erreur inconnue' }));
    const message =
      Array.isArray(error.message)
        ? error.message.join(' | ')
        : error.message ?? `Erreur HTTP ${res.status}`;
    throw new Error(message);
  }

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

  if (!res.ok) {
    const error = await res.json().catch(() => ({ message: 'Erreur inconnue' }));
    throw new Error(error.message ?? `Erreur HTTP ${res.status}`);
  }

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

  if (!res.ok) {
    return [];
  }

  const body = await res.json();
  return body.data ?? [];
}
