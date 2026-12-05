import { authenticatedFetch } from './api-client';
import { authStorage } from './auth.storage';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://192.168.42.75:3000';

export interface Produit {
  id: string;
  numero_serie: string;
  modele: string;
  reference_lot?: string;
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

export interface ProductHistoryProof {
  id: string;
  url_fichier: string;
  type_mime: string;
  date_capture: string;
  type_source: string;
}

export interface ProductHistoryEvent {
  id: string;
  horodatage: string;
  nature_evenement: string;
  libelle: string;
  acteur_responsable: string | null;
  localisation: string | null;
  statut_resultant: string | null;
  description?: string;
  preuves: ProductHistoryProof[];
}

async function demander<T>(url: string): Promise<T> {
  const token = await authStorage.getAccessToken();
  const response = await authenticatedFetch(url, { headers: { 'x-channel': 'MOBILE', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    throw new Error(response.status === 403
      ? (message || 'Accès refusé : produit rattaché à une autre organisation')
      : message || `Erreur serveur (${response.status})`);
  }
  return body.data ?? body;
}

export const produitsApi = {
  rechercher(query: string, mode?: 'numero_serie'): Promise<Produit[]> {
    const modeParam = mode ? `&mode=${mode}` : '';
    return demander(`${API_BASE}/api/v1/products/search?q=${encodeURIComponent(query)}${modeParam}`);
  },
  obtenir(id: string): Promise<ProduitDetails> {
    return demander(`${API_BASE}/api/v1/products/${encodeURIComponent(id)}/details`);
  },
  obtenirHistorique(id: string): Promise<ProductHistoryEvent[]> {
    return demander(`${API_BASE}/api/v1/products/${encodeURIComponent(id)}/history`);
  },
};
