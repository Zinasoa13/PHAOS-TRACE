import { authenticatedFetch, readApiError } from './api-client';
import type { PersistedMenageItem } from './imports.api';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export type TypeOperationMenage = 'VENTE' | 'DISTRIBUTION';
export type StatutValidationMenage = 'VALIDEE' | 'NON_VALIDEE';

export interface MenageItem extends PersistedMenageItem {
  type_operation?: TypeOperationMenage | null;
  statut_validation?: StatutValidationMenage;
  statut_vente?: string;
}

export interface MenagesFiltrageReponse {
  items: MenageItem[];
  total: number;
  page: number;
  limit: number;
  compteurs: {
    total: number;
    validee: number;
    non_validee: number;
    vente: number;
    distribution: number;
  };
}

export interface FiltresMenages {
  region?: string;
  type_operation?: TypeOperationMenage | '';
  statut?: StatutValidationMenage | '';
  lot?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export async function fetchMenages(
  filtres: FiltresMenages = {},
): Promise<MenagesFiltrageReponse> {
  const params = new URLSearchParams();
  if (filtres.region?.trim()) params.set('region', filtres.region.trim());
  if (filtres.type_operation) params.set('type_operation', filtres.type_operation);
  if (filtres.statut) params.set('statut', filtres.statut);
  if (filtres.lot?.trim()) params.set('lot', filtres.lot.trim());
  if (filtres.search?.trim()) params.set('search', filtres.search.trim());
  if (filtres.page) params.set('page', String(filtres.page));
  if (filtres.limit) params.set('limit', String(filtres.limit));

  const qs = params.toString();
  const res = await authenticatedFetch(
    `${API_BASE}/api/v1/menages${qs ? `?${qs}` : ''}`,
    {
      headers: {
        'Content-Type': 'application/json',
        'x-channel': 'WEB',
      },
    },
  );
  if (!res.ok) {
    throw await readApiError(res);
  }
  const body = (await res.json()) as { data?: MenagesFiltrageReponse };
  return (
    body.data ?? {
      items: [],
      total: 0,
      page: 1,
      limit: 500,
      compteurs: {
        total: 0,
        validee: 0,
        non_validee: 0,
        vente: 0,
        distribution: 0,
      },
    }
  );
}
