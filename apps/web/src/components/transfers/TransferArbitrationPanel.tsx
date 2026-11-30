import React, { useState } from 'react';
import {
  Scale,
  Ban,
  CheckCircle2,
  AlertOctagon,
  FileText,
  AlertTriangle,
  Lock,
  ArrowRight,
  ShieldCheck,
  Building2,
  Calendar,
  Layers,
} from 'lucide-react';
import type { TransfertItem } from '../../services/transfers.service';

interface TransferArbitrationPanelProps {
  transfert: TransfertItem;
  onResolve: (payload: {
    proces_verbal_regularisation: string;
    quantite_retenue?: number;
    commentaire?: string;
  }) => Promise<void>;
  onBlock: (payload: {
    justification: string;
    commentaire?: string;
  }) => Promise<void>;
  isSubmitting?: boolean;
  className?: string;
}

export const TransferArbitrationPanel: React.FC<TransferArbitrationPanelProps> = ({
  transfert,
  onResolve,
  onBlock,
  isSubmitting = false,
  className = '',
}) => {
  const quantiteExpediee = Number(transfert.quantite_expediee ?? 0);
  const quantiteRecue = Number(transfert.quantite_recue ?? 0);
  const ecart = quantiteRecue - quantiteExpediee;
  const estAnomalie = transfert.statut === 'anomalie';
  const estBloque = transfert.statut === 'bloque';
  const estValide = transfert.statut === 'valide';

  // États du formulaire d'arbitrage
  const [justification, setJustification] = useState<string>('');
  const [quantiteRetenue, setQuantiteRetenue] = useState<number>(quantiteRecue);
  const [commentaire, setCommentaire] = useState<string>('');
  const [actionConfirmation, setActionConfirmation] = useState<
    'resolve' | 'block' | null
  >(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return '—';
    try {
      return new Date(dateStr).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  const handleActionClick = (type: 'resolve' | 'block') => {
    setValidationError(null);
    const texteNettoye = justification.trim();
    if (!texteNettoye) {
      setValidationError(
        type === 'resolve'
          ? 'La rédaction du procès-verbal de régularisation ou justification est obligatoire.'
          : 'Une justification textuelle obligatoire est exigée pour bloquer formellement le transfert.',
      );
      return;
    }
    if (texteNettoye.length < 5) {
      setValidationError(
        'La justification saisie doit être détaillée et comporter au moins 5 caractères.',
      );
      return;
    }
    setActionConfirmation(type);
  };

  const handleConfirmerAction = async () => {
    const texte = justification.trim();
    if (!texte) return;

    if (actionConfirmation === 'resolve') {
      await onResolve({
        proces_verbal_regularisation: texte,
        quantite_retenue: Number(quantiteRetenue),
        commentaire: commentaire.trim() || undefined,
      });
    } else if (actionConfirmation === 'block') {
      await onBlock({
        justification: texte,
        commentaire: commentaire.trim() || undefined,
      });
    }
    setActionConfirmation(null);
  };

  return (
    <div
      className={`rounded-xl border bg-white shadow-sm overflow-hidden ${
        estBloque
          ? 'border-red-300'
          : estValide
            ? 'border-emerald-300'
            : 'border-orange-200'
      } ${className}`}
    >
      {/* En-tête du panneau d'arbitrage */}
      <div
        className={`px-6 py-4 flex flex-wrap items-center justify-between gap-4 border-b ${
          estBloque
            ? 'bg-red-50 border-red-200'
            : estValide
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-gradient-to-r from-orange-50 to-amber-50 border-orange-200'
        }`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`p-2.5 rounded-lg ${
              estBloque
                ? 'bg-red-600 text-white'
                : estValide
                  ? 'bg-emerald-600 text-white'
                  : 'bg-orange-600 text-white'
            }`}
          >
            {estBloque ? (
              <Ban className="w-5 h-5" />
            ) : estValide ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <Scale className="w-5 h-5" />
            )}
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              Arbitrage Superadmin — Dossier de transfert
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full font-semibold uppercase ${
                  estBloque
                    ? 'bg-red-100 text-red-800'
                    : estValide
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-orange-100 text-orange-900 border border-orange-300'
                }`}
              >
                {transfert.statut}
              </span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Rapprochement logistique & régularisation comptable des stocks
            </p>
          </div>
        </div>

        {/* Synthèse rapide des volumes */}
        <div className="flex items-center gap-4 text-xs font-medium">
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-white rounded-lg border border-slate-200 shadow-2xs">
            <span className="text-slate-500">Expédié :</span>
            <span className="font-bold text-slate-800">{quantiteExpediee}</span>
          </div>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-white rounded-lg border border-slate-200 shadow-2xs">
            <span className="text-slate-500">Reçu :</span>
            <span className="font-bold text-slate-800">{quantiteRecue}</span>
          </div>
          <div
            className={`px-3 py-1.5 rounded-lg border font-bold ${
              ecart === 0
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}
          >
            Écart : {ecart > 0 ? `+${ecart}` : ecart}
          </div>
        </div>
      </div>

      <div className="p-6 space-y-6">
        {/* Rappel du motif d'anomalie et déclarations */}
        {transfert.motif_anomalie && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold text-amber-900">
                  Déclaration initiale d'anomalie
                </h4>
                <p className="text-sm text-amber-800 mt-1">
                  {transfert.motif_anomalie}
                </p>
                {transfert.valide_par && (
                  <p className="text-xs text-amber-700 mt-2">
                    Consigné par : <strong>{transfert.valide_par}</strong>
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Si le dossier est déjà bloqué */}
        {estBloque && (
          <div className="rounded-lg border border-red-300 bg-red-50 p-5 space-y-3">
            <div className="flex items-center gap-2.5 text-red-900 font-bold text-base">
              <AlertOctagon className="w-5 h-5 text-red-600" />
              Transfert définitivement bloqué en litige
            </div>
            <p className="text-sm text-red-800 leading-relaxed">
              Ce dossier a été arbitré et verrouillé irrévocablement. Les unités rattachées sont
              bloquées au statut <code className="bg-red-200/80 px-1.5 py-0.5 rounded font-mono text-red-900">bloque</code> et
              aucun mouvement ou distribution ne peut être initié. L'alerte officielle demeure active
              au registre des contentieux logistiques.
            </p>
            {transfert.commentaire_resolution && (
              <div className="bg-white/80 rounded-md p-3 border border-red-200 text-xs text-slate-800">
                <strong>Justification du blocage :</strong> {transfert.commentaire_resolution}
              </div>
            )}
            <div className="flex flex-wrap gap-4 text-xs text-red-700 pt-1">
              <span>Arbitré par : <strong>{transfert.valide_par ?? 'SUPERADMIN'}</strong></span>
              {transfert.date_validation && (
                <span>Date de blocage : <strong>{formatDate(transfert.date_validation)}</strong></span>
              )}
            </div>
          </div>
        )}

        {/* Si le dossier est régularisé / validé */}
        {estValide && (
          <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-5 space-y-3">
            <div className="flex items-center gap-2.5 text-emerald-900 font-bold text-base">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              Transfert régularisé et stocks mis à jour
            </div>
            <p className="text-sm text-emerald-800 leading-relaxed">
              La régularisation des stocks a été arbitrée avec succès. Les stocks de l'entrepôt source
              et destination ont été ajustés conformément à la décision, les unités ont été réintégrées
              en stock disponible et l'anomalie a été clôturée.
            </p>
            {transfert.proces_verbal_regularisation && (
              <div className="bg-white/80 rounded-md p-3 border border-emerald-200 text-xs text-slate-800">
                <strong>Procès-verbal de régularisation :</strong> {transfert.proces_verbal_regularisation}
              </div>
            )}
            <div className="flex flex-wrap gap-4 text-xs text-emerald-700 pt-1">
              <span>Arbitré par : <strong>{transfert.valide_par ?? 'SUPERADMIN'}</strong></span>
              {transfert.date_validation && (
                <span>Date d'arbitrage : <strong>{formatDate(transfert.date_validation)}</strong></span>
              )}
            </div>
          </div>
        )}

        {/* Formulaire d'arbitrage (actif si le dossier est en anomalie) */}
        {estAnomalie && (
          <div className="space-y-5">
            <div className="border-l-4 border-orange-500 pl-4 py-1">
              <h4 className="text-sm font-bold text-slate-900">
                Instruction de l'écart & Saisie du Procès-Verbal
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Une justification textuelle circonstanciée est obligatoire avant toute décision
                (régularisation ou blocage définitif).
              </p>
            </div>

            {validationError && (
              <div
                role="alert"
                className="rounded-lg border border-red-300 bg-red-50 p-3.5 text-xs text-red-800 flex items-center gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                {validationError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2 space-y-1.5">
                <label
                  htmlFor="arbitration-pv"
                  className="block text-xs font-bold uppercase tracking-wider text-slate-700"
                >
                  Procès-verbal / Justification obligatoire{' '}
                  <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="arbitration-pv"
                  rows={4}
                  value={justification}
                  onChange={(e) => {
                    setJustification(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder="Rédigez le procès-verbal d'instruction de l'écart (constat, explications logistiques, décisions sur les quantités)..."
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 focus:outline-none"
                />
                <p className="text-2xs text-slate-400 flex items-center justify-between">
                  <span>Minimum 5 caractères requis.</span>
                  <span>{justification.length} caractère(s)</span>
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="arbitration-qty"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-700"
                  >
                    Quantité retenue à l'arrivée
                  </label>
                  <input
                    id="arbitration-qty"
                    type="number"
                    min={0}
                    value={quantiteRetenue}
                    onChange={(e) => setQuantiteRetenue(Math.max(0, parseInt(e.target.value || '0', 10)))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 font-semibold focus:border-orange-500 focus:outline-none"
                  />
                  <p className="text-2xs text-slate-500">
                    Volume qui sera effectivement incrémenté sur le stock disponible récepteur en cas de régularisation.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="arbitration-comment"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-700"
                  >
                    Observation interne (optionnel)
                  </label>
                  <input
                    id="arbitration-comment"
                    type="text"
                    value={commentaire}
                    onChange={(e) => setCommentaire(e.target.value)}
                    placeholder="Note interne de gestion..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Actions d'arbitrage Superadmin */}
            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Lock className="w-4 h-4 text-slate-400" />
                <span>Action réservée au rôle <strong>SUPERADMIN</strong></span>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleActionClick('block')}
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-red-300 bg-white text-red-700 text-sm font-semibold hover:bg-red-50 hover:border-red-400 transition disabled:opacity-50"
                >
                  <Ban className="w-4 h-4 text-red-600" />
                  Bloquer définitivement
                </button>

                <button
                  type="button"
                  onClick={() => handleActionClick('resolve')}
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 shadow-sm transition disabled:opacity-50"
                >
                  <Scale className="w-4 h-4" />
                  Régulariser les stocks
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal de confirmation de l'action */}
      {actionConfirmation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl space-y-4 border border-slate-100">
            <div className="flex items-center gap-3">
              <div
                className={`p-3 rounded-full ${
                  actionConfirmation === 'resolve'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-red-100 text-red-700'
                }`}
              >
                {actionConfirmation === 'resolve' ? (
                  <Scale className="w-6 h-6" />
                ) : (
                  <Ban className="w-6 h-6" />
                )}
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-900">
                  {actionConfirmation === 'resolve'
                    ? 'Confirmer la régularisation des stocks'
                    : 'Confirmer le blocage définitif du transfert'}
                </h4>
                <p className="text-xs text-slate-500">
                  Dossier #{transfert.id.slice(0, 8).toUpperCase()}
                </p>
              </div>
            </div>

            <div className="text-sm text-slate-700 space-y-2 bg-slate-50 p-4 rounded-lg border border-slate-200">
              {actionConfirmation === 'resolve' ? (
                <>
                  <p>
                    Vous allez régulariser ce transfert avec une quantité retenue de{' '}
                    <strong>{quantiteRetenue} unité(s)</strong> (écart initial :{' '}
                    {ecart}).
                  </p>
                  <ul className="list-disc pl-5 text-xs text-slate-600 space-y-1">
                    <li>Mise à jour définitive du stock cible (+{quantiteRetenue})</li>
                    <li>Sortie du transit de l'entrepôt source</li>
                    <li>Rattachement des produits à l'entrepôt de destination</li>
                    <li>Clôture de l'anomalie et archivage du PV</li>
                  </ul>
                </>
              ) : (
                <>
                  <p className="text-red-900 font-medium">
                    Attention : cette opération de blocage est irrévocable.
                  </p>
                  <ul className="list-disc pl-5 text-xs text-red-700 space-y-1">
                    <li>Le statut du transfert bascule définitivement à « bloque »</li>
                    <li>
                      Toutes les unités rattachées sont verrouillées en litige (interdiction de distribution)
                    </li>
                    <li>
                      L'alerte d'écart de stock est maintenue active au registre des contentieux
                    </li>
                  </ul>
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setActionConfirmation(null)}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmerAction()}
                disabled={isSubmitting}
                className={`px-5 py-2 rounded-lg text-sm font-semibold text-white shadow-sm transition ${
                  actionConfirmation === 'resolve'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {isSubmitting
                  ? 'Traitement...'
                  : actionConfirmation === 'resolve'
                    ? 'Valider la régularisation'
                    : 'Confirmer le blocage'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
