import { authenticatedFetch } from './api-client';
/**
 * Service API Web pour la gestion des inventaires et la résolution des anomalies (Tâche 5.5).
 */
import { useAuthStore } from '../store/auth.store';
import type { PiecePreuveItem } from '../components/inventaire/VisionneusePreuvesModal';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export type DecisionResolution = 'valide_apres_regularisation' | 'rejete';
export type ScoreRisque = 'vert' | 'orange' | 'rouge';
export type StatutControle = 'soumis' | 'conforme' | 'anomalie' | 'resolu';

export interface EntrepotInfo {
  id: string;
  nom: string;
  libelle_lieu?: string;
  latitude: number;
  longitude: number;
  nom_contact?: string;
  telephone_contact?: string;
}

export interface ProduitAssocie {
  id: string;
  numero_serie: string;
  modele?: string;
  statut_conformite?: string;
  statut_stock?: string;
}

export interface ControleInventaireItem {
  id: string;
  type_controle: string;
  lieu_entrepot: string;
  nom_responsable: string;
  contact_responsable?: string;
  latitude?: number | null;
  longitude?: number | null;
  score_risque: ScoreRisque;
  statut: StatutControle;
  decision_resolution?: string | null;
  commentaire_resolution?: string | null;
  resolu_par?: string | null;
  date_resolution?: string | null;
  entrepot_id: string;
  entrepot?: EntrepotInfo;
  piecesPreuve?: PiecePreuveItem[];
  produits?: ProduitAssocie[];
  date_creation: string;
}

export interface ResolveAnomaliePayload {
  decision: DecisionResolution;
  commentaire: string;
}

function getAuthHeaders(): HeadersInit {
  const token = useAuthStore.getState().accessToken;
  return {
    'Content-Type': 'application/json',
    'x-channel': 'WEB',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export const inventaireApi = {
  /**
   * Récupère la liste des contrôles d'inventaire classés en risque Orange et Rouge.
   */
  async listerControles(
    filtres?: { score_risque?: string; statut?: string },
  ): Promise<ControleInventaireItem[]> {
    const params = new URLSearchParams();
    if (filtres?.score_risque) {
      params.append('score_risque', filtres.score_risque);
    }
    if (filtres?.statut) {
      params.append('statut', filtres.statut);
    }

    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await authenticatedFetch(`${API_BASE}/api/v1/inventory/anomalies${qs}`, {
      headers: getAuthHeaders(),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(
        err.message ||
          `Erreur lors de la récupération des anomalies (${res.status})`,
      );
    }

    const data = await res.json();
    return Array.isArray(data) ? data : data.data || [];
  },

  /**
   * Récupère le dossier complet d'un contrôle d'inventaire avec ses preuves, coordonnées GPS et l'entrepôt.
   */
  async obtenirControle(id: string): Promise<ControleInventaireItem> {
    const res = await authenticatedFetch(`${API_BASE}/api/v1/inventory/${id}`, {
      headers: getAuthHeaders(),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(
        err.message ||
          `Impossible de charger le contrôle d’inventaire (${res.status})`,
      );
    }

    const data = await res.json();
    return data.data || data;
  },

  /**
   * Résout et clôture une anomalie d'inventaire en enregistrant la décision et le compte-rendu du Superadmin.
   */
  async resoudreAnomalie(
    id: string,
    payload: ResolveAnomaliePayload,
  ): Promise<ControleInventaireItem> {
    const res = await authenticatedFetch(`${API_BASE}/api/v1/inventory/${id}/resolve`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(
        err.message ||
          `Échec de la résolution de l’anomalie (${res.status})`,
      );
    }

    const data = await res.json();
    return data.data || data;
  },
};
