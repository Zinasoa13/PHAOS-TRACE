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

function getApiBaseUrl(): string {
  const envUrl =
    (import.meta as unknown as { env?: Record<string, string> }).env
      ?.VITE_API_URL || 'http://localhost:3000';
  return envUrl.replace(/\/$/, '');
}

function getAuthHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (typeof localStorage !== 'undefined') {
    const token =
      localStorage.getItem('phaos_access_token') ||
      localStorage.getItem('access_token') ||
      localStorage.getItem('token');
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }
  return headers;
}

async function httpJson<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${getApiBaseUrl()}${path.startsWith('/') ? '' : '/'}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: {
      ...getAuthHeaders(),
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let message = `Erreur HTTP ${response.status}`;
    try {
      const errBody = (await response.json()) as {
        message?: string | string[];
      };
      if (Array.isArray(errBody?.message)) {
        message = errBody.message.join(', ');
      } else if (typeof errBody?.message === 'string') {
        message = errBody.message;
      }
    } catch {
      // Corps non JSON
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export const ordersApi = {
  async listerRapprochements(): Promise<ReconciliationItem[]> {
    const res = await httpJson<
      | { data?: Array<Record<string, unknown>> }
      | Array<Record<string, unknown>>
    >('/api/v1/expeditions/brouillons-livraison');

    const rawList: Array<Record<string, unknown>> = Array.isArray(res)
      ? res
      : Array.isArray(res?.data)
        ? res.data
        : [];

    return rawList.map((row: Record<string, unknown>) => {
      const commande = (row.commande ?? {}) as Record<string, unknown>;
      const produitsReserves = Array.isArray(commande.produitsReserves)
        ? (commande.produitsReserves as Array<Record<string, unknown>>)
        : [];

      const quantiteCommandee = produitsReserves.reduce(
        (acc: number, item: Record<string, unknown>) => {
          const qte = Number(
            item.quantite_reservee ?? item.quantiteReservee ?? 1,
          );
          return acc + (Number.isFinite(qte) ? qte : 1);
        },
        0,
      );

      const brouillon = Number(
        row.quantite_brouillon_deduction ??
          row.quantiteBrouillonDeduction ??
          row.quantite_livree ??
          0,
      );

      const qteBl = Number(
        row.quantite_bl_dolibarr ??
          row.quantiteBlDolibarr ??
          row.quantite_livree ??
          brouillon,
      );

      return {
        expeditionId: String(row.id ?? row.expeditionId ?? ''),
        commandeId: String(row.commande_id ?? row.commandeId ?? ''),
        referenceDolibarr: String(
          commande.reference_dolibarr ??
            row.referenceDolibarr ??
            row.commande_id ??
            '',
        ),
        bonCommandeRef: String(
          commande.bon_commande_ref ?? row.bonCommandeRef ?? '',
        ),
        bonLivraisonRef:
          (row.bon_livraison_ref as string | null | undefined) ??
          (row.bonLivraisonRef as string | null | undefined) ??
          null,
        bonLivraisonUrl:
          (row.bon_livraison_url as string | null | undefined) ??
          (row.bonLivraisonUrl as string | null | undefined) ??
          null,
        clientNom: (commande.client_nom as string | null | undefined) ?? null,
        clientTiersId:
          (commande.client_tiers_id as string | null | undefined) ?? null,
        quantiteCommandee:
          quantiteCommandee > 0 ? quantiteCommandee : brouillon,
        quantiteBlDolibarr: Number.isFinite(qteBl) ? qteBl : 0,
        quantiteBrouillonPhaos: Number.isFinite(brouillon) ? brouillon : 0,
        statutExpedition: String(row.statut ?? row.statutExpedition ?? 'livre'),
        dateDepart: (row.date_depart as string | null | undefined) ?? null,
        dateArrivee: (row.date_arrivee as string | null | undefined) ?? null,
        dateLivraison: (row.date_livraison as string | null | undefined) ?? null,
        latitudeDepart:
          row.latitude_depart !== undefined && row.latitude_depart !== null
            ? Number(row.latitude_depart)
            : null,
        longitudeDepart:
          row.longitude_depart !== undefined && row.longitude_depart !== null
            ? Number(row.longitude_depart)
            : null,
        precisionGpsDepart:
          row.precision_gps_depart !== undefined &&
          row.precision_gps_depart !== null
            ? Number(row.precision_gps_depart)
            : null,
        latitudeArrivee:
          row.latitude_arrivee !== undefined && row.latitude_arrivee !== null
            ? Number(row.latitude_arrivee)
            : null,
        longitudeArrivee:
          row.longitude_arrivee !== undefined && row.longitude_arrivee !== null
            ? Number(row.longitude_arrivee)
            : null,
        precisionGpsArrivee:
          row.precision_gps_arrivee !== undefined &&
          row.precision_gps_arrivee !== null
            ? Number(row.precision_gps_arrivee)
            : null,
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
    payload?: {
      quantiteBlDolibarr?: number;
      bonLivraisonRef?: string | null;
    },
  ): Promise<ValidateReconciliationResponse> {
    return httpJson<ValidateReconciliationResponse>(
      `/api/v1/expeditions/${encodeURIComponent(expeditionId)}/valider`,
      {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
      },
    );
  },

  async declarerAnomalieLivraison(
    expeditionId: string,
    payload: CreateOrderDiscrepancyPayload,
  ): Promise<DeclareDiscrepancyResponse> {
    return httpJson<DeclareDiscrepancyResponse>(
      `/api/v1/expeditions/${encodeURIComponent(expeditionId)}/anomalie`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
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

  async listerAlertes(): Promise<AlerteSystemeItem[]> {
    const res = await httpJson<
      { data?: AlerteSystemeItem[] } | AlerteSystemeItem[]
    >('/api/v1/alertes');
    if (Array.isArray(res)) return res;
    return Array.isArray(res?.data) ? res.data : [];
  },

  async traiterAlerte(id: string): Promise<AlerteSystemeItem> {
    const res = await httpJson<
      { data?: AlerteSystemeItem } | AlerteSystemeItem
    >(`/api/v1/alertes/${encodeURIComponent(id)}/traiter`, {
      method: 'PATCH',
    });
    return (res && typeof res === 'object' && 'data' in res && res.data
      ? res.data
      : res) as AlerteSystemeItem;
  },
};

export interface AlerteSystemeItem {
  id: string;
  type_anomalie: string;
  gravite: 'faible' | 'moyenne' | 'grave';
  couleur: 'vert' | 'orange' | 'rouge';
  statut: 'ouverte' | 'en_cours' | 'resolue';
  description: string;
  ecart_quantite?: number | null;
  date_detection: string;
  date_resolution?: string | null;
  metadata?: {
    expedition_id?: string;
    commande_id?: string;
    reference_dolibarr?: string;
    bon_commande_ref?: string;
    bon_livraison_ref?: string | null;
    motif?: string;
    commentaire?: string;
    quantite_reference_brouillon?: number;
    quantite_constatee?: number;
    ecart_absolu?: number;
    ecart_signe?: number;
    nature_ecart?: 'manquant' | 'excedentaire' | 'conforme';
    score_risque?: number;
    niveau_severite?: string;
    details_unites?: Array<{
      produit_id?: string;
      numero_serie?: string;
      modele?: string;
      quantite_reservee?: number;
      code_qr?: string | null;
    }>;
    pieces_justificatives?: {
      gps_depart?: {
        latitude?: number | null;
        longitude?: number | null;
        precision?: number | null;
      };
      gps_arrivee?: {
        latitude?: number | null;
        longitude?: number | null;
        precision?: number | null;
      };
      photos_chargement?: Array<{ url?: string; uri?: string; legendaire?: string }>;
      photos_livraison?: Array<{ url?: string; uri?: string; legendaire?: string }>;
    };
  } | null;
}