import { authenticatedFetch, readApiError } from './api-client';
import type { PersistedMenageItem } from './imports.api';
import type { SuiviUsageResume } from '../components/suivi/suiviUsage.utils';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export type CanalMenage = 'non-définis' | 'vente' | 'distribution';

export interface MenageItem extends PersistedMenageItem {
  canal: CanalMenage;
  /** Entreprise : suivis d'usage des foyers de ses lots (plus récent d'abord). */
  suivis?: SuiviUsageResume[];
}

export interface CompteursSuiviMenages {
  menages_suivis: number;
  jamais_suivis: number;
  incidents: number;
  satisfaction_moyenne: number | null;
}

export interface MenagesFiltrageReponse {
  items: MenageItem[];
  total: number;
  page: number;
  limit: number;
  compteurs: {
    total: number;
    vente: number;
    distribution: number;
    non_defini: number;
  };
  compteurs_suivi?: CompteursSuiviMenages;
}

export interface FiltresMenages {
  region?: string;
  canal?: Exclude<CanalMenage, 'non-définis'> | '';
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
  if (filtres.canal) params.set('canal', filtres.canal);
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
        vente: 0,
        distribution: 0,
        non_defini: 0,
      },
    }
  );
}
