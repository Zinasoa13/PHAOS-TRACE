const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export interface Produit {
  id: string;
  numero_serie: string;
  modele: string;
  categorie?: string;
  combustible?: string;
  materiau?: string;
  dimensions?: string;
  prix_indicatif?: number;
  masse?: number;
  rendement?: number;
  economie_combustible?: number;
  statut_conformite?: string;
  statut_stock?: string;
  unites_en_transit?: number;
  codeQr?: { id: string; code: string; statut: string };
}

async function demander<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { 'x-channel': 'WEB' } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    throw new Error(message || `Erreur serveur (${response.status})`);
  }
  return body.data ?? body;
}

export const produitsApi = {
  rechercher(query: string): Promise<Produit[]> {
    return demander(`${API_BASE}/api/v1/products/search?q=${encodeURIComponent(query)}`);
  },
  obtenir(id: string): Promise<Produit> {
    return demander(`${API_BASE}/api/v1/products/${encodeURIComponent(id)}`);
  },
};
