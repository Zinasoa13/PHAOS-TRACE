import {
  Printer,
  Download,
  CheckCircle2,
  PackageCheck,
  QrCode,
  ShieldCheck,
  Loader2,
  Truck,
  FileCheck2,
} from 'lucide-react';
import type { DolibarrValidatedOrder } from './DolibarrOrderSelector';

export interface ReservedProductItem {
  produitId: string;
  numeroSerie: string;
  modele: string;
  quantiteReservee: number;
  unitesEnTransit?: number;
  entrepotSourceNom?: string | null;
  statutStock: string;
  codeQr?: string | null;
  statutQr?: string | null;
}

export interface OrderSummaryDetails extends DolibarrValidatedOrder {
  statutCommandePhaos?: string;
  codeStatutPhaos?: 1 | 2 | 3;
  priseEnChargeConfirmee?: boolean;
  bonCommandeUrl?: string | null;
  bonLivraisonRef?: string | null;
  bonLivraisonUrl?: string | null;
  quantiteBrouillonDeduction?: number;
  unitesEnTransit?: number;
  produitsReserves: ReservedProductItem[];
}

interface OrderSummaryCardProps {
  order: OrderSummaryDetails | null;
  loadingDetails?: boolean;
  syncing?: boolean;
  exporting?: boolean;
  onConfirmTakeover: () => void;
  onExportBonCommande: () => void;
  onPrintBonCommande: () => void;
}

export function OrderSummaryCard({
  order,
  loadingDetails = false,
  syncing = false,
  exporting = false,
  onConfirmTakeover,
  onExportBonCommande,
  onPrintBonCommande,
}: OrderSummaryCardProps) {
  if (!order) {
    return (
      <section
        aria-label="Récapitulatif de la commande"
        className="flex min-h-[380px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900"
      >
        <PackageCheck className="h-10 w-10 text-slate-400" />
        <h3 className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-200">
          Aucune commande sélectionnée
        </h3>
        <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
          Sélectionnez une commande validée dans la liste Dolibarr pour consulter le bon de commande,
          les produits réservés et confirmer la prise en charge PHAOS.
        </p>
      </section>
    );
  }

  const totalUnitesTransit =
    order.unitesEnTransit ??
    order.produitsReserves.reduce(
      (sum: number, item: ReservedProductItem) => sum + (item.unitesEnTransit ?? 0),
      0,
    );

  const brouillonDeduction = order.quantiteBrouillonDeduction ?? 0;

  return (
    <section
      aria-label="Récapitulatif de la commande et produits réservés"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 dark:border-slate-800 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-lg font-extrabold text-slate-900 dark:text-white">
              {order.ref}
            </span>
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-200">
              Bon de commande : {order.bonCommandeRef}
            </span>
            {order.bonLivraisonRef ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-200">
                <FileCheck2 className="h-3.5 w-3.5" />
                BL : {order.bonLivraisonRef}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-800 dark:bg-sky-950/70 dark:text-sky-200">
              <Truck className="h-3.5 w-3.5" />
              Unités en transit : {totalUnitesTransit}
            </span>
            {order.priseEnChargeConfirmee ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Pris en charge PHAOS
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tiers destinataire :{' '}
            <strong className="font-semibold text-slate-800 dark:text-slate-200">
              {order.clientNom}
            </strong>{' '}
            <span className="font-mono text-slate-500">({order.clientTiersId})</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={onPrintBonCommande}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimer BC
          </button>

          <button
            type="button"
            onClick={onExportBonCommande}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Exporter BC
          </button>

          <button
            type="button"
            onClick={onConfirmTakeover}
            disabled={syncing || loadingDetails}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {syncing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            {syncing ? 'Synchronisation…' : 'Confirmer prise en charge PHAOS'}
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs dark:bg-slate-800/60 sm:grid-cols-4">
        <div>
          <span className="text-slate-500 dark:text-slate-400">Référence Dolibarr</span>
          <p className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
            {order.ref}
          </p>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400">Bon de livraison (BL)</span>
          <p className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
            {order.bonLivraisonRef || '—'}
          </p>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400">Brouillon déduction stock</span>
          <p className="mt-0.5 font-mono font-bold text-amber-700 dark:text-amber-300">
            {brouillonDeduction}
          </p>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400">Unités en transit</span>
          <p className="mt-0.5 font-mono text-sm font-bold text-sky-700 dark:text-sky-300">
            {totalUnitesTransit}
          </p>
        </div>
      </div>

      <div className="mt-5">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Équipements, numéros de série et QR codes réservés ({order.produitsReserves.length})
          </h3>
          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            En transit : {totalUnitesTransit} unité(s)
          </span>
        </div>

        {loadingDetails ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Chargement des lignes et réservations de la commande…
          </div>
        ) : order.produitsReserves.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500 dark:border-slate-700">
            Aucun produit ou QR code réservé associé pour le moment. La confirmation de prise en charge
            déclenchera la synchronisation et la réservation dans PHAOS.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
              <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800/80 dark:text-slate-300">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">N° de série</th>
                  <th className="px-3.5 py-2.5 font-semibold">Modèle</th>
                  <th className="px-3.5 py-2.5 font-semibold">QR Code</th>
                  <th className="px-3.5 py-2.5 font-semibold">Qté</th>
                  <th className="px-3.5 py-2.5 font-semibold">En transit</th>
                  <th className="px-3.5 py-2.5 font-semibold">État</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-slate-900">
                {order.produitsReserves.map((item: ReservedProductItem) => (
                  <tr key={item.produitId}>
                    <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {item.numeroSerie}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-700 dark:text-slate-300">
                      {item.modele}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-slate-600 dark:text-slate-400">
                      {item.codeQr ? (
                        <span className="inline-flex items-center gap-1">
                          <QrCode className="h-3.5 w-3.5 text-slate-400" />
                          {item.codeQr}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 font-semibold text-slate-800 dark:text-slate-200">
                      {item.quantiteReservee}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono font-semibold text-sky-700 dark:text-sky-300">
                      {item.unitesEnTransit ?? 0}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        {item.statutStock}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}