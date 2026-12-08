import type { DeliveryDraftItem } from '../components/orders/DeliveryDraftReview';
import type { PhotoPreuveExpedition } from '../pages/OrdersReconciliationPage';

export interface ReconciliationItem {
  expeditionId: string;
  commandeId: string;
  referenceDolibarr: string;
  bonCommandeRef: string;
  bonLivraisonRef?: string | null;
  bonLivraisonUrl?: string | null;
  clientNom?: string | null;
  clientTiersId?: string | null;
  quantiteCommandee: number;
  quantiteBlDolibarr: number;
  quantiteBrouillonPhaos: number;
  statutExpedition: string;
  dateDepart?: string | null;
  dateArrivee?: string | null;
  dateLivraison?: string | null;
  latitudeDepart?: number | null;
  longitudeDepart?: number | null;
  precisionGpsDepart?: number | null;
  latitudeArrivee?: number | null;
  longitudeArrivee?: number | null;
  precisionGpsArrivee?: number | null;
  photosChargement?: PhotoPreuveExpedition[];
  photosLivraison?: PhotoPreuveExpedition[];
}

export interface ValidateReconciliationResponse {
  success: boolean;
  message?: string;
  data?: {
    expeditionId: string;
    statutExpedition: 'livre';
    quantiteBrouillonDeduction: 0;
    unitesEnTransit: 0;
    produitsMisAJour: number;
    qrCodesMisAJour: number;
    dolibarrStockDecremente: boolean;
    dolibarrEnFileAttente: boolean;
  };
}

export interface CreateOrderDiscrepancyPayload {
  motif: string;
  quantite_constatee: number;
  commentaire?: string;
}

export interface DeclareDiscrepancyResponse {
  success: boolean;
  message?: string;
  data?: {
    expeditionId: string;
    commandeId: string;
    stock_physique_modifie: boolean;
    alerte: {
      id: string;
      type: 'ECART_LIVRAISON_COMMANDE';
      gravite: 'grave';
      couleur: 'rouge';
      nature_ecart: 'manquant' | 'excedentaire' | 'conforme';
      ecart_signe: number;
      score_risque: number;
      niveau_severite: 'CRITIQUE' | 'ELEVE' | 'MOYEN';
    };
  };
}

export interface TraiterExpeditionPayload {
  pv_arbitrage: string;
  quantite_validee?: number;
  commentaire?: string;
}

export interface BloquerExpeditionPayload {
  justification: string;
  commentaire?: string;
}

export interface ArbitrageActionResponse {
  success: boolean;
  message?: string;
  data?: {
    expeditionId: string;
    commandeId: string;
    statutExpedition: string;
    alerteStatut?: 'resolue' | 'en_litige';
    produitsVerrouilles?: number;
    dolibarrStockDecremente?: boolean;
  };
}

export interface AlerteSystemeItem {
  id: string;
  type_anomalie: string;
  gravite: string;
  couleur: string;
  statut: 'ouverte' | 'en_cours' | 'resolue';
  description: string;
  date_detection: string;
  date_resolution?: string | null;
  ecart_quantite?: number | null;
  metadata?: {
    pieces_justificatives?: {
      gps_depart?: { latitude?: number | null; longitude?: number | null; precision?: number | null };
      gps_arrivee?: { latitude?: number | null; longitude?: number | null; precision?: number | null };
      photos_chargement?: unknown[];
      photos_livraison?: unknown[];
    };
    bon_livraison_ref?: string | null;
    quantite_reference_brouillon?: number | null;
    quantite_constatee?: number | null;
    score_risque?: number;
    niveau_severite?: string;
    nature_ecart?: string;
    ecart_signe?: number;
    reference_dolibarr?: string;
    details_unites?: Array<{
      numero_serie?: string;
      produit_id?: string;
      modele?: string;
      quantite_reservee?: number;
    }>;
    [key: string]: unknown;
  };
}

function getApiBaseUrl(): string {
  const envUrl =
    (import.meta as unknown as { env?: Record<string, string> }).env
      ?.VITE_API_URL || 'http://localhost:3000';
  return envUrl.replace(/\/$/, '');
}

function getAuthHeaders(): HeadersInit {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (typeof localStorage !== 'undefined') {
    const token =
      localStorage.getItem('phaos_access_token') ||
      localStorage.getItem('access_token') ||
      localStorage.getItem('token');
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function httpJson<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${getApiBaseUrl()}${path.startsWith('/') ? '' : '/'}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: { ...getAuthHeaders(), ...(init?.headers ?? {}) },
  });

  if (!response.ok) {
    let message = `Erreur HTTP ${response.status}`;
    try {
      const errBody = (await response.json()) as { message?: string | string[] };
      if (Array.isArray(errBody?.message)) message = errBody.message.join(', ');
      else if (typeof errBody?.message === 'string') message = errBody.message;
    } catch {
      // Corps non JSON
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

export const ordersApi = {
  async listerAlertes(): Promise<AlerteSystemeItem[]> {
    const res = await httpJson<{ data?: AlerteSystemeItem[] } | AlerteSystemeItem[]>(
      '/api/v1/alertes',
    );
    return Array.isArray(res) ? res : (res.data ?? []);
  },

  async traiterAlerte(alertId: string): Promise<unknown> {
    return httpJson(
      `/api/v1/alertes/${encodeURIComponent(alertId)}/traiter`,
      { method: 'PATCH' },
    );
  },

  async listerRapprochements(): Promise<ReconciliationItem[]> {
    const res = await httpJson<
      | { data?: Array<Record<string, unknown>> }
      | Array<Record<string, unknown>>
    >('/api/v1/expeditions/brouillons-livraison');

    const rawList = Array.isArray(res)
      ? res
      : Array.isArray(res?.data)
        ? res.data
        : [];

    return rawList.map((row: Record<string, unknown>) => {
      const commande = (row.commande ?? {}) as Record<string, unknown>;
      const reserves = Array.isArray(commande.produitsReserves)
        ? (commande.produitsReserves as Array<Record<string, unknown>>)
        : [];
      const qteCmd = reserves.reduce(
        (acc, it) => acc + (Number(it.quantite_reservee ?? 1) || 1),
        0,
      );
      const brouillon = Number(
        row.quantite_brouillon_deduction ?? row.quantite_livree ?? 0,
      );
      const qteBl = Number(row.quantite_bl_dolibarr ?? row.quantite_livree ?? brouillon);

      return {
        expeditionId: String(row.id ?? ''),
        commandeId: String(row.commande_id ?? ''),
        referenceDolibarr: String(commande.reference_dolibarr ?? row.commande_id ?? ''),
        bonCommandeRef: String(commande.bon_commande_ref ?? ''),
        bonLivraisonRef: (row.bon_livraison_ref as string | null) ?? null,
        bonLivraisonUrl: (row.bon_livraison_url as string | null) ?? null,
        clientNom: (commande.client_nom as string | null) ?? null,
        clientTiersId: (commande.client_tiers_id as string | null) ?? null,
        quantiteCommandee: qteCmd > 0 ? qteCmd : brouillon,
        quantiteBlDolibarr: Number.isFinite(qteBl) ? qteBl : 0,
        quantiteBrouillonPhaos: Number.isFinite(brouillon) ? brouillon : 0,
        statutExpedition: String(row.statut ?? 'livre'),
        dateDepart: (row.date_depart as string | null) ?? null,
        dateArrivee: (row.date_arrivee as string | null) ?? null,
        dateLivraison: (row.date_livraison as string | null) ?? null,
        latitudeDepart:
          row.latitude_depart != null ? Number(row.latitude_depart) : null,
        longitudeDepart:
          row.longitude_depart != null ? Number(row.longitude_depart) : null,
        precisionGpsDepart:
          row.precision_gps_depart != null ? Number(row.precision_gps_depart) : null,
        latitudeArrivee:
          row.latitude_arrivee != null ? Number(row.latitude_arrivee) : null,
        longitudeArrivee:
          row.longitude_arrivee != null ? Number(row.longitude_arrivee) : null,
        precisionGpsArrivee:
          row.precision_gps_arrivee != null ? Number(row.precision_gps_arrivee) : null,
        photosChargement: Array.isArray(row.photos_chargement)
          ? (row.photos_chargement as PhotoPreuveExpedition[])
          : [],
        photosLivraison: Array.isArray(row.photos_livraison)
          ? (row.photos_livraison as PhotoPreuveExpedition[])
          : [],
      };
    });
  },

  async validerRapprochement(
    expeditionId: string,
    payload?: { quantiteBlDolibarr?: number; bonLivraisonRef?: string | null },
  ): Promise<ValidateReconciliationResponse> {
    return httpJson<ValidateReconciliationResponse>(
      `/api/v1/expeditions/${encodeURIComponent(expeditionId)}/valider`,
      { method: 'POST', body: JSON.stringify(payload ?? {}) },
    );
  },

  async declarerAnomalieLivraison(
    expeditionId: string,
    payload: CreateOrderDiscrepancyPayload,
  ): Promise<DeclareDiscrepancyResponse> {
    return httpJson<DeclareDiscrepancyResponse>(
      `/api/v1/expeditions/${encodeURIComponent(expeditionId)}/anomalie`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
  },

  async traiterExpedition(
    expeditionId: string,
    payload: TraiterExpeditionPayload,
  ): Promise<ArbitrageActionResponse> {
    return httpJson<ArbitrageActionResponse>(
      `/api/v1/expeditions/${encodeURIComponent(expeditionId)}/traiter`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
  },

  async bloquerExpedition(
    expeditionId: string,
    payload: BloquerExpeditionPayload,
  ): Promise<ArbitrageActionResponse> {
    return httpJson<ArbitrageActionResponse>(
      `/api/v1/expeditions/${encodeURIComponent(expeditionId)}/bloquer`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
  },

  draftToReconciliation(draft: DeliveryDraftItem): ReconciliationItem {
    return {
      expeditionId: draft.expeditionId,
      commandeId: draft.commandeId,
      referenceDolibarr: draft.referenceDolibarr,
      bonCommandeRef: draft.bonCommandeRef,
      bonLivraisonRef: draft.bonLivraisonRef ?? null,
      bonLivraisonUrl: draft.bonLivraisonUrl ?? null,
      quantiteCommandee: draft.quantiteBrouillonDeduction,
      quantiteBlDolibarr: draft.quantiteBrouillonDeduction,
      quantiteBrouillonPhaos: draft.quantiteBrouillonDeduction,
      statutExpedition: 'livre',
      dateLivraison: draft.dateLivraison ?? null,
    };
  },
};