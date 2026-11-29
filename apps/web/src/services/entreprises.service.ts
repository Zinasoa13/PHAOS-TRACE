import { authenticatedFetch, readApiError } from './api-client';
import { nettoyerPayload, type UtilisateurDto } from './users.service';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

function getAuthHeaders(): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'x-channel': 'WEB',
  };
}

export interface OrganisationDto {
  id: string;
  name: string;
  code: string;
  type: string;
  email?: string;
  phone?: string;
  address?: string;
  formeJuridique?: string;
  activite?: string;
  responsableNom?: string;
  contactResponsable?: string;
  dolibarrTiersId?: string;
  createdAt?: string;
}

export interface ResponsableEntreprisePayload {
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  phoneNumber?: string;
  address?: string;
  roleId?: string;
}

export interface CreateEnterprisePayload {
  name: string;
  code: string;
  type: 'COMPANY';
  email?: string;
  address?: string;
  formeJuridique?: string;
  activite?: string;
  responsableNom?: string;
  contactResponsable?: string;
  typeClient?: string;
  synchroniserDolibarr?: boolean;
  responsable: ResponsableEntreprisePayload;
}

export interface CreateEnterpriseResponse {
  success: boolean;
  message: string;
  data: {
    entreprise: OrganisationDto;
    utilisateur: UtilisateurDto;
    mot_de_passe_temporaire: string;
    dolibarr_tiers_id?: string;
  };
}

export interface ListOrganizationsResponse {
  success: boolean;
  data: OrganisationDto[];
}

/** Code organisation deterministe et unique généré côté client pour le formulaire. */
export function genererCodeEntreprise(nom: string): string {
  const racine = nom
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 6) || 'ENT';
  return `${racine}-${Date.now().toString(36).toUpperCase()}`;
}

/**
 * Crée l'entreprise, synchronise le tiers Dolibarr et crée le responsable
 * rattaché en une seule requête. Les erreurs API sont propagées avec leur
 * `body.message` exact.
 */
export async function createEnterprise(
  payload: CreateEnterprisePayload,
): Promise<CreateEnterpriseResponse> {
  const corps = nettoyerPayload(payload as unknown as Record<string, unknown>);
  const res = await authenticatedFetch(`${API_BASE}/api/v1/auth/entreprises`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(corps),
  });

  if (!res.ok) throw await readApiError(res);
  return res.json() as Promise<CreateEnterpriseResponse>;
}

/** Liste des entreprises (organisations de type COMPANY). */
export async function listEnterprises(): Promise<ListOrganizationsResponse> {
  const res = await authenticatedFetch(`${API_BASE}/api/v1/organizations?type=COMPANY`, {
    method: 'GET',
    headers: getAuthHeaders(),
  });

  if (!res.ok) throw await readApiError(res);
  return res.json() as Promise<ListOrganizationsResponse>;
}
