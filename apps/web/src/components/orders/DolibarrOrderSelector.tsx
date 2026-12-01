import { useMemo } from 'react';
import { Search, CheckCircle2, FileText, Building2, Calendar } from 'lucide-react';

export type CommandeCanal = 'dolibarr_validee' | 'bon_commande_direct';

export interface DolibarrValidatedOrder {
  id: string;
  ref: string;
  bonCommandeRef: string;
  clientTiersId: string;
  clientNom: string;
  dateCommande: string;
  montantTotal?: number;
  devise?: string;
  statutLibelle?: string;
  nombreLignes?: number;
}

interface DolibarrOrderSelectorProps {
  canal: CommandeCanal;
  onCanalChange: (canal: CommandeCanal) => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  orders: DolibarrValidatedOrder[];
  selectedOrderId: string | null;
  onSelectOrder: (order: DolibarrValidatedOrder) => void;
  loading?: boolean;
  errorMessage?: string | null;
}

export function DolibarrOrderSelector({
  canal,
  onCanalChange,
  searchQuery,
  onSearchQueryChange,
  orders,
  selectedOrderId,
  onSelectOrder,
  loading = false,
  errorMessage = null,
}: DolibarrOrderSelectorProps) {
  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((item) =>
      [item.ref, item.bonCommandeRef, item.clientNom, item.clientTiersId]
        .filter(Boolean)
        .some((field) => field.toLowerCase().includes(q)),
    );
  }, [orders, searchQuery]);

  return (
    <section
      aria-label="Sélection du canal et des commandes validées Dolibarr"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Canal Commande • Dolibarr Validées
          </span>
          <h2 className="mt-1.5 text-base font-bold text-slate-900 dark:text-slate-100">
            Sélection de commande validée
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Choisissez une commande validée dans Dolibarr pour préparer la prise en charge logistique PHAOS.
          </p>
        </div>

        <div
          role="group"
          aria-label="Canal de commande"
          className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800"
        >
          <button
            type="button"
            onClick={() => onCanalChange('dolibarr_validee')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              canal === 'dolibarr_validee'
                ? 'bg-slate-900 text-white shadow-xs dark:bg-emerald-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            Commandes validées
          </button>
          <button
            type="button"
            onClick={() => onCanalChange('bon_commande_direct')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              canal === 'bon_commande_direct'
                ? 'bg-slate-900 text-white shadow-xs dark:bg-emerald-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            Par bon de commande
          </button>
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="dolibarr-order-search" className="sr-only">
          Rechercher une commande Dolibarr ou un bon de commande
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            id="dolibarr-order-search"
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder={
              canal === 'bon_commande_direct'
                ? 'Rechercher par référence de bon de commande (ex. BC-2026-014)...'
                : 'Rechercher par réf. commande Dolibarr, client ou tiers...'
            }
            className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-9 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {errorMessage}
        </div>
      ) : null}

      <div className="mt-4 max-h-[380px] space-y-2.5 overflow-y-auto pr-1">
        {loading ? (
          <div className="space-y-2.5">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-20 animate-pulse rounded-xl border border-slate-100 bg-slate-100/80 dark:border-slate-800 dark:bg-slate-800/60"
              />
            ))}
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Aucune commande validée Dolibarr ne correspond à ce filtre.
          </div>
        ) : (
          filteredOrders.map((order) => {
            const isSelected = order.id === selectedOrderId;
            const formattedDate = new Date(order.dateCommande).toLocaleDateString('fr-FR', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            });

            return (
              <button
                key={order.id}
                type="button"
                onClick={() => onSelectOrder(order)}
                className={`w-full rounded-xl border p-3.5 text-left transition ${
                  isSelected
                    ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-600/20 dark:border-emerald-500 dark:bg-emerald-950/35'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                      {order.ref}
                    </span>
                    <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200">
                      {order.statutLibelle || 'Validée Dolibarr'}
                    </span>
                  </div>
                  {typeof order.montantTotal === 'number' ? (
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {order.montantTotal.toLocaleString('fr-FR')} {order.devise || 'MGA'}
                    </span>
                  ) : null}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="h-3.5 w-3.5 text-slate-400" />
                    <strong className="font-medium text-slate-800 dark:text-slate-200">
                      {order.clientNom}
                    </strong>{' '}
                    ({order.clientTiersId})
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <FileText className="h-3.5 w-3.5 text-slate-400" />
                    BC : <span className="font-mono">{order.bonCommandeRef}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
                    {formattedDate}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}