import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, RefreshCw } from 'lucide-react';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import {
  DolibarrOrderSelector,
  type CommandeCanal,
  type DolibarrValidatedOrder,
} from '../components/orders/DolibarrOrderSelector';
import {
  OrderSummaryCard,
  type OrderSummaryDetails,
} from '../components/orders/OrderSummaryCard';
import { ordersApi } from '../services/orders.api';

/**
 * Tâche 2.3 — Interface Web Superadmin : Formulaire et canal Commande (/admin/commandes).
 * Permet de sélectionner une commande validée dans Dolibarr, consulter le bon de commande,
 * afficher les équipements réservés et confirmer la prise en charge logistique dans PHAOS.
 */
export const OrdersManagementPage: React.FC = () => {
  const [canal, setCanal] = useState<CommandeCanal>('dolibarr_validee');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [orders, setOrders] = useState<DolibarrValidatedOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [selectedDetails, setSelectedDetails] = useState<OrderSummaryDetails | null>(null);

  const [loadingList, setLoadingList] = useState<boolean>(true);
  const [loadingDetails, setLoadingDetails] = useState<boolean>(false);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);

  const [listError, setListError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const chargerCommandes = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const data = await ordersApi.getValidatedDolibarrOrders();
      setOrders(data);
    } catch (err: unknown) {
      setListError(
        err instanceof Error
          ? err.message
          : 'Impossible de récupérer les commandes validées Dolibarr.',
      );
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void chargerCommandes();
  }, [chargerCommandes]);

  const handleSelectOrder = async (order: DolibarrValidatedOrder) => {
    setSelectedOrderId(order.id);
    setActionError(null);
    setSuccessMessage(null);
    setLoadingDetails(true);
    try {
      const detail = await ordersApi.getOrderDetails(order.ref || order.id);
      setSelectedDetails({
        ...order,
        ...detail,
        clientNom: detail.clientNom || order.clientNom,
      });
    } catch {
      // Si pas encore synchronisée dans PHAOS, on affiche le récapitulatif Dolibarr initial
      setSelectedDetails({
        ...order,
        priseEnChargeConfirmee: false,
        produitsReserves: [],
      });
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleConfirmTakeover = async () => {
    if (!selectedDetails) return;
    setSyncing(true);
    setActionError(null);
    setSuccessMessage(null);

    try {
      const synchronized = await ordersApi.synchroniserCommande({
        reference_dolibarr: selectedDetails.ref,
        bon_commande_ref: selectedDetails.bonCommandeRef,
        client_tiers_id: selectedDetails.clientTiersId,
        client_nom: selectedDetails.clientNom,
        date_commande: selectedDetails.dateCommande,
      });
      setSelectedDetails(synchronized);
      setSuccessMessage(
        `Commande ${synchronized.ref} prise en charge dans SYSTEME PHAOS (${synchronized.produitsReserves.length} équipement(s) réservé(s)).`,
      );
      await chargerCommandes();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Erreur réseau lors de la synchronisation de la commande.',
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleExportBonCommande = async () => {
    if (!selectedDetails) return;
    setExporting(true);
    setActionError(null);
    try {
      await ordersApi.exportBonCommande(
        selectedDetails.id || selectedDetails.ref,
        selectedDetails.bonCommandeRef,
      );
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Impossible d'exporter le bon de commande.",
      );
    } finally {
      setExporting(false);
    }
  };

  const handlePrintBonCommande = () => {
    window.print();
  };

  return (
    <WorkspaceLayout active="dashboard" tag="· Canal Commande Dolibarr">
      <div className="min-h-screen space-y-6 bg-slate-50 p-6 text-slate-900">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 print:hidden">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-emerald-600 p-2.5 text-white shadow-xs">
              <ClipboardCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">
                Gestion des Commandes — Canal Dolibarr
              </h1>
              <p className="text-sm text-slate-600">
                Sélection des commandes validées Dolibarr, consultation du bon de commande et réservation des équipements PHAOS.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void chargerCommandes()}
            disabled={loadingList || syncing}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loadingList ? 'animate-spin' : ''}`} />
            {loadingList ? 'Actualisation...' : 'Actualiser Dolibarr'}
          </button>
        </header>

        {actionError && (
          <div
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 print:hidden"
          >
            {actionError}
          </div>
        )}

        {successMessage && (
          <div
            role="status"
            className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 print:hidden"
          >
            {successMessage}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 print:hidden">
            <DolibarrOrderSelector
              canal={canal}
              onCanalChange={setCanal}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              orders={orders}
              selectedOrderId={selectedOrderId}
              onSelectOrder={(order) => void handleSelectOrder(order)}
              loading={loadingList}
              errorMessage={listError}
            />
          </div>

          <div className="lg:col-span-7">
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
    </WorkspaceLayout>
  );
};

export default OrdersManagementPage;
