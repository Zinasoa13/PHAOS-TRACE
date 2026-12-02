import { FileCheck2, Clock, ShieldAlert, ExternalLink } from 'lucide-react';

export interface DeliveryDraftItem {
  expeditionId: string;
  commandeId: string;
  referenceDolibarr: string;
  bonCommandeRef: string;
  bonLivraisonRef?: string | null;
  bonLivraisonUrl?: string | null;
  quantiteBrouillonDeduction: number;
  dateLivraison?: string;
  statutBrouillon?: 'en_attente_validation' | 'valide';
}

interface DeliveryDraftReviewProps {
  draft: DeliveryDraftItem | null;
  notificationRecue?: boolean;
  onValidateDraftStock?: (draft: DeliveryDraftItem) => void;
  validating?: boolean;
}

export function DeliveryDraftReview({
  draft,
  notificationRecue = false,
  onValidateDraftStock,
  validating = false,
}: DeliveryDraftReviewProps) {
  if (!draft) {
    return (
      <section
        aria-label="Revue du brouillon de livraison et de déduction de stock"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Clock className="h-4 w-4 text-slate-400" />
          <span>
            Aucun brouillon de livraison en attente de revue pour cette commande.
          </span>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Revue du brouillon de livraison et de déduction de stock"
      className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-sm dark:border-amber-900/60 dark:bg-amber-950/20"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-900/70 dark:text-amber-200">
              <FileCheck2 className="h-3.5 w-3.5" />
              Brouillon de stock (attente revue Superadmin)
            </span>
            {notificationRecue ? (
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200">
                Événement expedition.livraison.brouillon_cree reçu
              </span>
            ) : null}
          </div>

          <p className="mt-2 text-xs text-slate-700 dark:text-slate-300">
            Bon de livraison (BL) rattaché :{' '}
            <strong className="font-mono text-slate-900 dark:text-white">
              {draft.bonLivraisonRef || 'En cours de génération Dolibarr'}
            </strong>
            {draft.bonLivraisonUrl ? (
              <a
                href={draft.bonLivraisonUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-2 inline-flex items-center gap-1 font-semibold text-emerald-700 underline hover:text-emerald-800 dark:text-emerald-400"
              >
                Consulter BL
                <ExternalLink className="h-3 w-3" />
              </a>
            ) : null}
          </p>

          <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
            Quantité en brouillon de déduction :{' '}
            <strong className="font-mono text-sm font-extrabold text-amber-800 dark:text-amber-300">
              {draft.quantiteBrouillonDeduction} unité(s)
            </strong>
          </p>
        </div>

        {onValidateDraftStock ? (
          <button
            type="button"
            disabled={validating}
            onClick={() => onValidateDraftStock(draft)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-amber-800 disabled:opacity-50"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            {validating ? 'Validation…' : 'Valider la déduction de stock'}
          </button>
        ) : null}
      </div>

      <p className="mt-3 text-[11px] text-amber-900/80 dark:text-amber-200/80">
        Aucun décrément définitif du stock physique disponible des entrepôts n'est appliqué
        tant que vous n'avez pas validé ce brouillon.
      </p>
    </section>
  );
}