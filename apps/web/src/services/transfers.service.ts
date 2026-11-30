import { authenticatedFetch, readApiError } from './api-client';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export type StatutTransfert =
  | 'initie'
  | 'en_transit'
  | 'reception_brouillon'
  | 'valide'
  | 'bloque'
  | 'anomalie';

export interface EntrepotTransfert {
  id: string;
  nom: string;
  code?: string;
  libelle_lieu?: string;
  nom_contact?: string;
  telephone_contact?: string;
  latitude?: number | null;
  longitude?: number | null;
}

export interface ProduitTransfert {
  id: string;
  numero_serie: string;
  modele: string;
  reference_lot?: string;
  statut_stock?: string;
  statut_conformite?: string;
  codeQr?: {
    id?: string;
    code?: string;
    statut?: string;
  };
}

export interface TransfertItem {
  id: string;
  entrepot_source_id: string;
  entrepot_destination_id: string;
  statut: StatutTransfert;
  quantite_expediee: number;
  quantite_recue: number;
  quantite_brouillon_deduction: number;
  latitude_expedition?: number | null;
  longitude_expedition?: number | null;
  date_expedition?: string | null;
  latitude_reception?: number | null;
  longitude_reception?: number | null;
  date_reception?: string | null;
  photos_chargement?: string[];
  photo_bon_enlevement?: string | null;
  photos_dechargement?: string[];
  produits_recus_ids?: string[];
  commentaire_resolution?: string | null;
  proces_verbal_regularisation?: string | null;
  motif_anomalie?: string | null;
  valide_par?: string | null;
  date_validation?: string | null;
  date_creation: string;
  date_mise_a_jour: string;
  entrepotSource?: EntrepotTransfert;
  entrepotDestination?: EntrepotTransfert;
  produits?: ProduitTransfert[];
  produitsRecus?: ProduitTransfert[];
}

/**
 * Service API Web pour le rapprochement et le contrôle des transferts inter-entrepôts (Tâche 8.4).
 */
export const transfersService = {
  /**
   * Récupère la liste des transferts avec possibilité de filtrage par statut.
   */
  async listerTransferts(filtre?: { statut?: string }): Promise<TransfertItem[]> {
    const params = new URLSearchParams();
    if (filtre?.statut) {
      params.set('statut', filtre.statut);
    }
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await authenticatedFetch(`${API_BASE}/api/v1/transfers${query}`, {
      method: 'GET',
    });

    if (!res.ok) {
      throw await readApiError(res);
    }

    const data = await res.json();
    return Array.isArray(data) ? data : data?.data || [];
  },

  /**
   * Récupère spécifiquement les transferts en attente de validation (statut: reception_brouillon).
   */
  async listerTransfertsEnAttente(): Promise<TransfertItem[]> {
    return this.listerTransferts({ statut: 'reception_brouillon' });
  },

  /**
   * Récupère le détail exhaustif d'un dossier de transfert.
   */
  async obtenirTransfert(id: string): Promise<TransfertItem> {
    const res = await authenticatedFetch(`${API_BASE}/api/v1/transfers/${id}`, {
      method: 'GET',
    });

    if (!res.ok) {
      throw await readApiError(res);
    }

    return res.json();
  },

  /**
   * Tâche 8.5 — Valide un transfert conforme (écart = 0).
   * Double écriture atomique : décrément source, incrément cible, solde du transit
   * et passage des produits en stock rattachés au nouvel entrepôt.
   */
  async validateTransfer(id: string, commentaire?: string): Promise<TransfertItem> {
    const res = await authenticatedFetch(`${API_BASE}/api/v1/transfers/${id}/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commentaire }),
    });

    if (!res.ok) {
      throw await readApiError(res);
    }

    return res.json();
  },

  /** Alias français pour validateTransfer */
  async validerTransfert(id: string, commentaire?: string): Promise<TransfertItem> {
    return this.validateTransfer(id, commentaire);
  },

  /**
   * Tâche 8.6 — Déclare une anomalie d'écart sur un transfert (écart ≠ 0).
   * Marque le transfert en anomalie, calcule le risque et consigne l'alerte officielle.
   */
  async declareTransferAnomaly(
    id: string,
    payload: { motif: string; commentaire?: string; forcer_anomalie?: boolean },
  ): Promise<TransfertItem> {
    const res = await authenticatedFetch(`${API_BASE}/api/v1/transfers/${id}/anomaly`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw await readApiError(res);
    }

    return res.json();
  },

  /**
   * Alias rétrocompatible pour declareTransferAnomaly
   */
  async declarerAnomalie(
    id: string,
    motif: string,
    commentaire?: string,
  ): Promise<TransfertItem> {
    return this.declareTransferAnomaly(id, { motif, commentaire });
  },

  /**
   * Tâche 8.7 — Régularise un transfert en anomalie suite à arbitrage Superadmin.
   * Transmet le procès-verbal de régularisation, ajuste les stocks et clôture l'anomalie.
   */
  async resolveTransferAnomaly(
    id: string,
    payload: {
      proces_verbal_regularisation?: string;
      justification?: string;
      quantite_retenue?: number;
      commentaire?: string;
    },
  ): Promise<TransfertItem> {
    const res = await authenticatedFetch(
      `${API_BASE}/api/v1/transfers/${encodeURIComponent(id)}/resolve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );

    if (!res.ok) {
      throw await readApiError(res);
    }

    return res.json();
  },

  /** Alias français pour resolveTransferAnomaly */
  async regulariserTransfert(
    id: string,
    payload: {
      proces_verbal_regularisation?: string;
      justification?: string;
      quantite_retenue?: number;
      commentaire?: string;
    },
  ): Promise<TransfertItem> {
    return this.resolveTransferAnomaly(id, payload);
  },

  /**
   * Tâche 8.7 — Bloque définitivement un transfert en anomalie ou en litige.
   * Transmet la justification obligatoire, verrouille les unités en litige
   * et maintient l'alerte active dans le registre des contentieux.
   */
  async blockTransfer(
    id: string,
    payload: {
      justification: string;
      motif?: string;
      commentaire?: string;
    },
  ): Promise<TransfertItem> {
    const res = await authenticatedFetch(
      `${API_BASE}/api/v1/transfers/${encodeURIComponent(id)}/block`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );

    if (!res.ok) {
      throw await readApiError(res);
    }

    return res.json();
  },

  /** Alias français pour blockTransfer */
  async bloquerTransfert(
    id: string,
    payload: {
      justification: string;
      motif?: string;
      commentaire?: string;
    },
  ): Promise<TransfertItem> {
    return this.blockTransfer(id, payload);
  },
};
