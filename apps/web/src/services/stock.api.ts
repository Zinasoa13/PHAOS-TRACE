import { authenticatedFetch, readApiError } from './api-client';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export interface StockLotDetail {
  numero_lot: string;
  modele: string;
  entreprise_id: string | null;
  entreprise_nom: string | null;
  nombre_produits: number;
  total_unites: number;
  stock_dolibarr: number;
  source_stock: 'dolibarr' | 'local';
}

export interface StockEntrepriseSummary {
  total_stock: number;
  total_produits: number;
  source: 'dolibarr' | 'mixte' | 'local';
  erreurs_dolibarr: string[];
  lots: StockLotDetail[];
}

export async function fetchStockEntreprise(organizationId?: string): Promise<StockEntrepriseSummary> {
  const qs = organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : '';
  const res = await authenticatedFetch(`${API_BASE}/api/v1/stock${qs}`, {
    headers: { 'Content-Type': 'application/json', 'x-channel': 'WEB' },
  });
  if (!res.ok) throw await readApiError(res);
  const body = (await res.json()) as { data: StockEntrepriseSummary };
  return body.data;
}
