import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, AlertCircle, CheckCircle2, Truck, Warehouse } from 'lucide-react';
import {
  DolibarrOrderSelector,
  type CommandeCanal,
  type DolibarrValidatedOrder,
} from '../components/orders/DolibarrOrderSelector';
import {
  OrderSummaryCard,
  type OrderSummaryDetails,
} from '../components/orders/OrderSummaryCard';
import {
  DeliveryDraftReview,
  type DeliveryDraftItem,
} from '../components/orders/DeliveryDraftReview';
import { authenticatedFetch } from '../services/api-client';

// URL de l'API NestJS définie dans le fichier .env.
// Si la variable est vide, les requêtes utilisent le même domaine que le frontend
// (à condition qu'un reverse proxy redirige /api vers NestJS).
const API_BASE = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');

async function apiRequest<T>(
  path: string,
  init: RequestInit & { responseType?: 'blob' } = {},
): Promise<T> {
  const { responseType, ...fetchInit } = init;
  const headers = new Headers(fetchInit.headers);
  if (fetchInit.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const url = /^https?:\/\//i.test(path) ? path : `${API_BASE}${path}`;
  const response = await authenticatedFetch(url, { ...fetchInit, headers });
  if (responseType === 'blob') {
    return (await response.blob()) as unknown as T;
  }
  const json = await response.json();
  if (json && typeof json === 'object' && 'data' in json && json.data !== undefined) {
    return json.data as T;
  }
  return json as T;
}

function formatApiError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

interface SynchroniserCommandeResponse {
  commandeId: string;
  referenceDolibarr: string;
  bonCommandeRef: string;
  statutCommande: string;
  codeStatut: 1 | 2 | 3;
  unitesEnTransit?: number;
  produitsReserves?: OrderSummaryDetails['produitsReserves'];
  bonCommandeUrl?: string | null;
  message?: string;
}

interface StockTransitEntrepot {
  entrepotId: string | null;
  entrepotNom: string;
  unitesEnTransit: number;
}

interface StockTransitResume {
  totalUnitesEnTransit: number;
  parEntrepot: StockTransitEntrepot[];
}

interface BrouillonLivraisonApiItem {
  id: string;
  commande_id: string;
  bon_livraison_ref?: string | null;
  bon_livraison_url?: string | null;
  quantite_brouillon_deduction?: number;
  date_livraison?: string;
  commande?: {
    reference_dolibarr?: string;
    bon_commande_ref?: string;
  };
}

export default function OrdersManagementPage() {
  const [canal, setCanal] = useState<CommandeCanal>('dolibarr_validee');
  const [searchQuery, setSearchQuery] = useState('');
  const [orders, setOrders] = useState<DolibarrValidatedOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [selectedDetails, setSelectedDetails] = useState<OrderSummaryDetails | null>(null);
  const [drafts, setDrafts] = useState<DeliveryDraftItem[]>([]);
  const [brouillonNotifRecue, setBrouillonNotifRecue] = useState(false);
  const [transitResume, setTransitResume] = useState<StockTransitResume>({
    totalUnitesEnTransit: 0,
    parEntrepot: [],
  });

  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [listError, setListError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const fetchTransitSummary = useCallback(async () => {
    try {
      const data = await apiRequest<StockTransitResume>(
        '/api/v1/entrepots/stock/transit',
      );
      if (data && typeof data.totalUnitesEnTransit === 'number') {
        setTransitResume(data);
      }
    } catch {
      // Non bloquant
    }
  }, []);

  const fetchDeliveryDrafts = useCallback(async () => {
    try {
      const res = await apiRequest<{ data?: BrouillonLivraisonApiItem[] } | BrouillonLivraisonApiItem[]>(
        '/api/v1/expeditions/brouillons-livraison',
      );
      const raw = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
      const mapped: DeliveryDraftItem[] = raw.map((item: BrouillonLivraisonApiItem) => ({
        expeditionId: item.id,
        commandeId: item.commande_id,
        referenceDolibarr: item.commande?.reference_dolibarr ?? item.commande_id,
        bonCommandeRef: item.commande?.bon_commande_ref ?? '',
        bonLivraisonRef: item.bon_livraison_ref ?? null,
        bonLivraisonUrl: item.bon_livraison_url ?? null,
        quantiteBrouillonDeduction: item.quantite_brouillon_deduction ?? 0,
        dateLivraison: item.date_livraison,
        statutBrouillon: 'en_attente_validation',
      }));
      setDrafts(mapped);
    } catch {
      // Non bloquant
    }
  }, []);

  useEffect(() => {
    const handleBrouillonEvent = (event: Event) => {
      const customEvent = event as CustomEvent<DeliveryDraftItem>;
      if (customEvent.detail) {
        setDrafts((prev: DeliveryDraftItem[]) => [
          customEvent.detail,
          ...prev.filter((d) => d.expeditionId !== customEvent.detail.expeditionId),
        ]);
      }
      setBrouillonNotifRecue(true);
      void fetchDeliveryDrafts();
      void fetchTransitSummary();
    };

    window.addEventListener('expedition.livraison.brouillon_cree', handleBrouillonEvent);
    return () => {
      window.removeEventListener(
        'expedition.livraison.brouillon_cree',
        handleBrouillonEvent,
      );
    };
  }, [fetchDeliveryDrafts, fetchTransitSummary]);

  const fetchValidatedOrders = useCallback(async () => {
    setLoadingList(true);
    setListError(null);

    try {
      const params = new URLSearchParams({ canal });
      if (searchQuery.trim()) {
        params.set('q', searchQuery.trim());
      }

      const data = await apiRequest<DolibarrValidatedOrder[]>(
        `/api/v1/commandes/dolibarr/validees?${params.toString()}`,
      );
      const list = Array.isArray(data) ? data : [];
      setOrders(list);

      if (list.length > 0 && !selectedOrderId) {
        setSelectedOrderId(list[0].id);
      } else if (selectedOrderId && !list.some((o) => o.id === selectedOrderId)) {
        setSelectedOrderId(list[0]?.id ?? null);
      }
    } catch (err: unknown) {
      setListError(
        formatApiError(err, 'Impossible de charger les commandes validées depuis Dolibarr.'),
      );
    } finally {
      setLoadingList(false);
    }
  }, [canal, searchQuery, selectedOrderId]);

  const fetchOrderDetails = useCallback(
    async (orderId: string) => {
      setLoadingDetails(true);
      try {
        const details = await apiRequest<OrderSummaryDetails>(
          `/api/v1/commandes/dolibarr/${encodeURIComponent(orderId)}/apercu`,
        );
        setSelectedDetails(details);
      } catch {
        const fallback = orders.find((o) => o.id === orderId) ?? null;
        setSelectedDetails(
          fallback
            ? {
                ...fallback,
                produitsReserves: [],
              }
            : null,
        );
      } finally {
        setLoadingDetails(false);
      }
    },
    [orders],
  );

  useEffect(() => {
    void fetchValidatedOrders();
    void fetchTransitSummary();
    void fetchDeliveryDrafts();
  }, [fetchValidatedOrders, fetchTransitSummary, fetchDeliveryDrafts]);

  useEffect(() => {
    if (!selectedOrderId) {
      setSelectedDetails(null);
      return;
    }
    void fetchOrderDetails(selectedOrderId);
  }, [selectedOrderId, fetchOrderDetails]);

  async function handleConfirmTakeover() {
    if (!selectedDetails || syncing) return;
    setSyncing(true);
    setActionFeedback(null);

    try {
      const payload = {
        dolibarrOrderId: selectedDetails.id,
        reference_dolibarr: selectedDetails.ref,
        bon_commande_ref: selectedDetails.bonCommandeRef,
        client_tiers_id: selectedDetails.clientTiersId,
        date_commande: selectedDetails.dateCommande,
        canal,
      };

      const res = await apiRequest<SynchroniserCommandeResponse>(
        '/api/v1/commandes/synchroniser',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );

      setSelectedDetails((prev: OrderSummaryDetails | null) =>
        prev
          ? {
              ...prev,
              priseEnChargeConfirmee: true,
              statutCommandePhaos: res.statutCommande,
              codeStatutPhaos: res.codeStatut,
              unitesEnTransit: res.unitesEnTransit ?? prev.unitesEnTransit,
              bonCommandeUrl: res.bonCommandeUrl ?? prev.bonCommandeUrl,
              produitsReserves: res.produitsReserves ?? prev.produitsReserves,
            }
          : prev,
      );

      void fetchTransitSummary();

      setActionFeedback({
        type: 'success',
        text:
          res.message ||
          `Commande ${selectedDetails.ref} synchronisée et prise en charge dans PHAOS.`,
      });
    } catch (err: unknown) {
      setActionFeedback({
        type: 'error',
        text: formatApiError(
          err,
          'Erreur réseau ou serveur lors de la synchronisation de la commande.',
        ),
      });
    } finally {
      setSyncing(false);
    }
  }

  async function handleExportBonCommande() {
    if (!selectedDetails || exporting) return;
    setExporting(true);
    setActionFeedback(null);

    try {
      if (selectedDetails.bonCommandeUrl) {
        window.open(selectedDetails.bonCommandeUrl, '_blank', 'noopener,noreferrer');
      } else {
        const blob = await apiRequest<Blob>(
          `/api/v1/commandes/${encodeURIComponent(selectedDetails.id)}/bon-commande/export`,
          { responseType: 'blob' } as RequestInit & { responseType?: 'blob' },
        );
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `bon-commande-${selectedDetails.bonCommandeRef}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      }

      setActionFeedback({
        type: 'success',
        text: `Bon de commande ${selectedDetails.bonCommandeRef} prêt au téléchargement.`,
      });
    } catch (err: unknown) {
      setActionFeedback({
        type: 'error',
        text: formatApiError(
          err,
          'Impossible de télécharger le bon de commande Dolibarr.',
        ),
      });
    } finally {
      setExporting(false);
    }
  }

  function handlePrintBonCommande() {
    if (!selectedDetails) return;
    window.print();
  }

  const activeDraft =
    drafts.find(
      (d) =>
        d.commandeId === selectedDetails?.id ||
        d.referenceDolibarr === selectedDetails?.ref,
    ) ??
    drafts[0] ??
    null;

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Superadmin • Gestion des Commandes
          </p>
          <h1 className="mt-0.5 text-2xl font-extrabold text-slate-900 dark:text-white">
            Commandes & Prise en Charge Dolibarr
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Sélectionnez une commande validée Dolibarr, vérifiez les équipements réservés et
            confirmez la prise en charge logistique dans PHAOS TRACE.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void fetchValidatedOrders();
            void fetchTransitSummary();
            void fetchDeliveryDrafts();
          }}
          disabled={loadingList}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
          Actualiser Dolibarr
        </button>
      </header>

      <section
        aria-label="Compteur unités en transit par entrepôt source"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300">
              <Truck className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Unités en transit (global PHAOS)
              </p>
              <p className="font-mono text-xl font-extrabold text-slate-900 dark:text-white">
                {transitResume.totalUnitesEnTransit}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {transitResume.parEntrepot.map((ent: StockTransitEntrepot) => (
              <div
                key={ent.entrepotId ?? ent.entrepotNom}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800/70"
              >
                <Warehouse className="h-3.5 w-3.5 text-slate-400" />
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {ent.entrepotNom} :
                </span>
                <span className="font-mono font-bold text-sky-700 dark:text-sky-300">
                  {ent.unitesEnTransit}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <DeliveryDraftReview
        draft={activeDraft}
        notificationRecue={brouillonNotifRecue}
      />

      {actionFeedback ? (
        <div
          role={actionFeedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium ${
            actionFeedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {actionFeedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{actionFeedback.text}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <DolibarrOrderSelector
            canal={canal}
            onCanalChange={setCanal}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            orders={orders}
            selectedOrderId={selectedOrderId}
            onSelectOrder={(order: DolibarrValidatedOrder) => {
              setSelectedOrderId(order.id);
              setActionFeedback(null);
            }}
            loading={loadingList}
            errorMessage={listError}
          />
        </div>

        <div className="xl:col-span-7">
          <OrderSummaryCard
            order={selectedDetails}
            loadingDetails={loadingDetails}
            syncing={syncing}
            exporting={exporting}
            onConfirmTakeover={() => void handleConfirmTakeover()}
            onExportBonCommande={() => void handleExportBonCommande()}
            onPrintBonCommande={handlePrintBonCommande}
          />
        </div>
      </div>
    </div>
  );
}