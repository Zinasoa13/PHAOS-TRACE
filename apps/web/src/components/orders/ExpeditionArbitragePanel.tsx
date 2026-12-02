import { useState } from 'react';
import { Lock, Scale, CheckCircle2 } from 'lucide-react';
import {
  ordersApi,
  type ArbitrageActionResponse,
} from '../../services/orders.api';

interface ExpeditionArbitragePanelProps {
  expeditionId: string;
  referenceDolibarr: string;
  quantiteBlDolibarr: number;
  quantiteBrouillonPhaos: number;
  statutExpedition: string;
  onArbitrageDone?: (result: ArbitrageActionResponse) => void;
}

export default function ExpeditionArbitragePanel({
  expeditionId,
  referenceDolibarr,
  quantiteBlDolibarr,
  quantiteBrouillonPhaos,
  statutExpedition,
  onArbitrageDone,
}: ExpeditionArbitragePanelProps) {
  const [pvArbitrage, setPvArbitrage] = useState('');
  const [quantiteValidee, setQuantiteValidee] = useState<number>(quantiteBlDolibarr);
  const [justification, setJustification] = useState('');
  const [commentaire, setCommentaire] = useState('');
  const [submitting, setSubmitting] = useState<'traiter' | 'bloquer' | null>(null);
  const [message, setMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const ecart = quantiteBlDolibarr - quantiteBrouillonPhaos;

  async function handleTraiter() {
    if (!pvArbitrage.trim() || submitting) {
      setMessage({
        type: 'error',
        text: 'Le PV d’arbitrage est obligatoire pour traiter et régulariser l’expédition.',
      });
      return;
    }
    setSubmitting('traiter');
    setMessage(null);
    try {
      const res = await ordersApi.traiterExpedition(expeditionId, {
        pv_arbitrage: pvArbitrage.trim(),
        quantite_validee: quantiteValidee,
        commentaire: commentaire.trim() || undefined,
      });
      setMessage({
        type: 'success',
        text:
          res.message ||
          `Expédition ${referenceDolibarr} régularisée (statut valide) et alerte clôturée.`,
      });
      onArbitrageDone?.(res);
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors du traitement.',
      });
    } finally {
      setSubmitting(null);
    }
  }

  async function handleBloquer() {
    if (!justification.trim() || submitting) {
      setMessage({
        type: 'error',
        text: 'La justification est obligatoire pour bloquer définitivement l’expédition.',
      });
      return;
    }
    setSubmitting('bloquer');
    setMessage(null);
    try {
      const res = await ordersApi.bloquerExpedition(expeditionId, {
        justification: justification.trim(),
        commentaire: commentaire.trim() || undefined,
      });
      setMessage({
        type: 'success',
        text:
          res.message ||
          `Expédition ${referenceDolibarr} bloquée, produits verrouillés en litige et alerte maintenue.`,
      });
      onArbitrageDone?.(res);
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors du blocage.',
      });
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Scale className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Arbitrage Superadmin — {referenceDolibarr}
          </h3>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          Statut : {statutExpedition} • Écart : {ecart > 0 ? `+${ecart}` : ecart}
        </span>
      </div>

      {message ? (
        <div
          className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            message.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {message.text}
        </div>
      ) : null}

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 dark:border-emerald-900/50 dark:bg-emerald-950/15">
          <p className="text-xs font-bold text-emerald-900 dark:text-emerald-300">
            Régularisation (Traiter)
          </p>
          <label className="mt-2 block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            PV d'arbitrage obligatoire *
          </label>
          <input
            type="text"
            value={pvArbitrage}
            onChange={(e) => setPvArbitrage(e.target.value)}
            placeholder="Ex. PV-ARB-2026-014"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />

          <label className="mt-2 block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            Quantité validée pour déduction stock
          </label>
          <input
            type="number"
            min={0}
            value={quantiteValidee}
            onChange={(e) =>
              setQuantiteValidee(Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0))
            }
            className="mt-1 w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>

        <div className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-3.5 dark:border-rose-900/50 dark:bg-rose-950/15">
          <p className="text-xs font-bold text-rose-900 dark:text-rose-300">
            Contentieux & verrouillage (Bloquer)
          </p>
          <label className="mt-2 block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            Justification du blocage obligatoire *
          </label>
          <input
            type="text"
            value={justification}
            onChange={(e) => setJustification(e.target.value)}
            placeholder="Ex. Non-conformité avérée, matériel retenu"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />

          <label className="mt-2 block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            Commentaire commun (optionnel)
          </label>
          <input
            type="text"
            value={commentaire}
            onChange={(e) => setCommentaire(e.target.value)}
            placeholder="Notes d'arbitrage..."
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap justify-end gap-2.5">
        <button
          type="button"
          disabled={!justification.trim() || submitting !== null}
          onClick={() => void handleBloquer()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Lock className="h-3.5 w-3.5" />
          {submitting === 'bloquer' ? 'Blocage…' : "Bloquer l'expédition"}
        </button>

        <button
          type="button"
          disabled={!pvArbitrage.trim() || submitting !== null}
          onClick={() => void handleTraiter()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {submitting === 'traiter' ? 'Traitement…' : 'Traiter'}
        </button>
      </div>
    </div>
  );
}