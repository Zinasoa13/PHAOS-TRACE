import { authStorage } from './auth.storage';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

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
  lotProduit?: { id: string; code_lot: string; signature_caracteristiques?: string };
  lotImport?: { id: string; nom_fichier: string; statut: string; empreinte_fichier: string };
}

export interface ProduitDetails extends Produit {
  donnees_commerciales: {
    libelle: string | null;
    description: string | null;
    prix_reference: number | null;
    reference: string | null;
  };
  dolibarr_indisponible: boolean;
  source_donnees: 'dolibarr' | 'local_fallback';
  message_information?: string;
}

async function demander<T>(url: string): Promise<T> {
  const token = await authStorage.getAccessToken();
  const response = await fetch(url, { headers: { 'x-channel': 'MOBILE', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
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
  obtenir(id: string): Promise<ProduitDetails> {
    return demander(`${API_BASE}/api/v1/products/${encodeURIComponent(id)}/details`);
  },
};
