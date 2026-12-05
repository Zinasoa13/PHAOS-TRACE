import { authenticatedFetch, readApiError } from './api-client';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export interface EntrepotDto {
  id: string;
  nom: string;
  code: string;
  libelle_lieu: string;
  adresse?: string | null;
  description?: string | null;
  is_default: boolean;
  dolibarr_warehouse_id?: string | null;
  stock_disponible: number;
  organizations?: Array<{ id: string; name: string }>;
}

export interface LotDisponibleDto {
  numero_lot: string;
  nombre_produits: number;
  unites: number;
}

export interface CreerEntrepotPayload {
  nom: string;
  code?: string;
  adresse?: string;
  description?: string;
  entrepriseIds: string[];
  lots: string[];
}

async function demander<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await authenticatedFetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'x-channel': 'WEB',
      ...init.headers,
    },
  });
  if (!response.ok) throw await readApiError(response);
  const body = (await response.json()) as { data: T };
  return body.data;
}

export function listerEntrepots(): Promise<EntrepotDto[]> {
  return demander('/api/v1/entrepots');
}

export function listerLotsEntrepotDefaut(): Promise<LotDisponibleDto[]> {
  return demander('/api/v1/entrepots/lots-disponibles');
}

export function creerEntrepot(
  payload: CreerEntrepotPayload,
): Promise<EntrepotDto> {
  return demander('/api/v1/entrepots', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
