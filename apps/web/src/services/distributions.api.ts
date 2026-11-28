import { authenticatedFetch } from './api-client';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export type CanalDistribution = 'gratuit' | 'subventionne';
export type StatutPaiementDistribution = 'non_applicable' | 'en_attente' | 'paye';

export interface DistributionItem {
  id: string;
  canal: CanalDistribution;
  produit_id: string;
  beneficiaire: string;
  nom_beneficiaire: string;
  prenom_beneficiaire: string;
  piece_identite: string;
  nom_projet: string;
  type_projet: string;
  responsable_financement: string;
  responsable_distributeur: string;
  region: string;
  commune: string;
  district: string;
  localite: string;
  prix: number | null;
  statut_paiement: StatutPaiementDistribution;
  latitude: number | null;
  longitude: number | null;
  date_capture_appareil: string;
  date_distribution: string;
  date_creation: string;
  produit?: {
    id: string;
    numero_serie: string;
    modele?: string;
    categorie?: string;
  };
  piecesPreuve?: Array<{
    id: string;
    url_fichier: string;
    type_mime: string;
    date_capture: string;
  }>;
}

function getAuthHeaders(): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'x-channel': 'WEB',
  };
}

export const distributionsApi = {
  async lister(filtres?: { canal?: CanalDistribution; region?: string }): Promise<DistributionItem[]> {
    const params = new URLSearchParams();
    if (filtres?.canal) params.set('canal', filtres.canal);
    if (filtres?.region) params.set('region', filtres.region);
    const query = params.toString() ? `?${params.toString()}` : '';

    const res = await authenticatedFetch(`${API_BASE}/api/v1/distributions${query}`, {
      headers: getAuthHeaders(),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.message || `Erreur chargement des distributions (${res.status})`);
    }
    return json.data ?? [];
  },
};

export default distributionsApi;
