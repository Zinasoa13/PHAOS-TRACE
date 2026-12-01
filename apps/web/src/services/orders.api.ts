import { authenticatedFetch, readApiError } from './api-client';
import type { DolibarrValidatedOrder } from '../components/orders/DolibarrOrderSelector';
import type { OrderSummaryDetails } from '../components/orders/OrderSummaryCard';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export interface StockEntrepotResume {
  entrepotId: string;
  entrepotNom: string;
  unitesEnTransit: number;
  unitesEnStock: number;
  unitesReservees: number;
}

export interface ResumeStockTransit {
  totalUnitesEnTransit: number;
  parEntrepot: StockEntrepotResume[];
}

export interface SynchroniserCommandePayload {
  reference_dolibarr: string;
  bon_commande_ref?: string;
  client_tiers_id?: string;
  client_nom?: string;
  date_commande?: string;
  produit_ids?: string[];
  numeros_serie?: string[];
  quantite?: number;
}

function getHeaders(): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'x-channel': 'WEB',
  };
}

/**
 * Service API Web pour le canal Commande et la synchronisation Dolibarr (Tâche 2.3).
 */
export const ordersApi = {
  /**
   * Récupère les commandes validées depuis Dolibarr / PHAOS.
   */
  async getValidatedDolibarrOrders(search?: string): Promise<DolibarrValidatedOrder[]> {
    const query = search?.trim()
      ? `?search=${encodeURIComponent(search.trim())}`
      : '';
    const res = await authenticatedFetch(`${API_BASE}/api/v1/commandes/dolibarr${query}`, {
      method: 'GET',
      headers: getHeaders(),
    });

    if (!res.ok) {
      throw await readApiError(res);
    }

    const body = await res.json();
    if (Array.isArray(body)) return body as DolibarrValidatedOrder[];
    return Array.isArray(body?.data) ? (body.data as DolibarrValidatedOrder[]) : [];
  },

  /**
   * Récupère le détail d'une commande et de ses équipements réservés.
   */
  async getOrderDetails(idOrRef: string): Promise<OrderSummaryDetails> {
    const res = await authenticatedFetch(
      `${API_BASE}/api/v1/commandes/${encodeURIComponent(idOrRef)}`,
      {
        method: 'GET',
        headers: getHeaders(),
      },
    );

    if (!res.ok) {
      throw await readApiError(res);
    }

    const body = await res.json();
    return (body?.data ?? body) as OrderSummaryDetails;
  },

  /**
   * Confirme la prise en charge logistique d'une commande dans SYSTEME PHAOS
   * et réserve les produits et QR codes associés (POST /api/v1/commandes/synchroniser).
   */
  async synchroniserCommande(
    payload: SynchroniserCommandePayload,
  ): Promise<OrderSummaryDetails> {
    const res = await authenticatedFetch(`${API_BASE}/api/v1/commandes/synchroniser`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw await readApiError(res);
    }

    const body = await res.json();
    return (body?.data ?? body) as OrderSummaryDetails;
  },

  /**
   * Télécharge le bon de commande Dolibarr au format CSV.
   */
  async exportBonCommande(idOrRef: string, bonCommandeRef?: string): Promise<void> {
    const res = await authenticatedFetch(
      `${API_BASE}/api/v1/commandes/${encodeURIComponent(idOrRef)}/bon-commande`,
      {
        method: 'GET',
      },
    );

    if (!res.ok) {
      throw await readApiError(res);
    }

    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bon-commande-${bonCommandeRef || idOrRef}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  /**
   * Récupère les compteurs d'unités en transit par entrepôt source (GET /api/v1/entrepots/transit).
   */
  async getTransitMetrics(): Promise<ResumeStockTransit> {
    const res = await authenticatedFetch(`${API_BASE}/api/v1/entrepots/transit`, {
      method: 'GET',
      headers: getHeaders(),
    });

    if (!res.ok) {
      throw await readApiError(res);
    }

    const body = await res.json();
    return (body?.data ?? body) as ResumeStockTransit;
  },
};
