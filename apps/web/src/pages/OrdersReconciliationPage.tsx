import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  MapPin,
  Camera,
  FileCheck2,
  RefreshCw,
  ShieldCheck,
  ArrowLeft,
  Siren,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ordersApi,
  type ReconciliationItem,
} from '../services/orders.api';

export interface PhotoPreuveExpedition {
  id?: string;
  uri?: string;
  url?: string;
  type_mime?: string;
  date_capture?: string;
  legendaire?: string;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return fallback;
}

function formatGps(
  lat?: number | null,
  lng?: number | null,
  precision?: number | null,
): string {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    Number.isNaN(lat) ||
    Number.isNaN(lng)
  ) {
    return 'Coordonnées GPS non enregistrées';
  }
  const prec =
    typeof precision === 'number' && !Number.isNaN(precision)
      ? ` (±${Math.round(precision)} m)`
      : '';
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}${prec}`;
}

function resolvePhotoSrc(photo: PhotoPreuveExpedition): string {
  const apiBase =
    (import.meta as unknown as { env?: Record<string, string> }).env
      ?.VITE_API_URL || 'http://localhost:3000';
  const raw = photo.url || photo.uri || '';
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  return `${apiBase.replace(/\/$/, '')}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

export default function OrdersReconciliationPage() {
  const [searchParams] = useSearchParams();
  const initialExpId = searchParams.get('expeditionId');

  const [items, setItems] = useState<ReconciliationItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialExpId);
  const [quantitesBlSaisies, setQuantitesBlSaisies] = useState<
    Record<string, number>
  >({});
  const [motifAnomalie, setMotifAnomalie] = useState('');
  const [commentaireAnomalie, setCommentaireAnomalie] = useState('');
  const [loading, setLoading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [declaringDiscrepancy, setDeclaringDiscrepancy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const chargerRapprochements = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await ordersApi.listerRapprochements();
      setItems(list);

      setQuantitesBlSaisies((prev) => {
        const next = { ...prev };
        for (const item of list) {
          if (next[item.expeditionId] === undefined) {
            next[item.expeditionId] = item.quantiteBlDolibarr;
          }
        }
        return next;
      });

      if (list.length > 0) {
        setSelectedId((prev) => {
          if (prev && list.some((i) => i.expeditionId === prev)) return prev;
          if (initialExpId && list.some((i) => i.expeditionId === initialExpId)) {
            return initialExpId;
          }
          return list[0].expeditionId;
        });
      } else {
        setSelectedId(null);
      }
    } catch (err: unknown) {
      setErrorMsg(
        getErrorMessage(
          err,
          'Impossible de charger les dossiers de rapprochement BL vs brouillon.',
        ),
      );
    } finally {
      setLoading(false);
    }
  }, [initialExpId]);

  useEffect(() => {
    void chargerRapprochements();
  }, [chargerRapprochements]);

  const selectedItem = useMemo(
    () => items.find((i) => i.expeditionId === selectedId) ?? null,
    [items, selectedId],
  );

  const quantiteBlEffective = selectedItem
    ? (quantitesBlSaisies[selectedItem.expeditionId] ??
      selectedItem.quantiteBlDolibarr)
    : 0;

  const quantiteBrouillonEffective = selectedItem
    ? selectedItem.quantiteBrouillonPhaos
    : 0;

  const ecartQuantite = quantiteBlEffective - quantiteBrouillonEffective;
  const zeroAnomalie =
    Boolean(selectedItem) &&
    quantiteBrouillonEffective > 0 &&
    ecartQuantite === 0;

  const peutDeclarerAnomalie =
    Boolean(selectedItem) &&
    !zeroAnomalie &&
    motifAnomalie.trim().length > 0;

  async function handleValiderNominal() {
    if (!selectedItem || !zeroAnomalie || validating) return;
    setValidating(true);
    setFeedback(null);

    try {
      const res = await ordersApi.validerRapprochement(
        selectedItem.expeditionId,
        {
          quantiteBlDolibarr: quantiteBlEffective,
          bonLivraisonRef: selectedItem.bonLivraisonRef,
        },
      );

      setItems((prev) =>
        prev.map((item) =>
          item.expeditionId === selectedItem.expeditionId
            ? {
                ...item,
                quantiteBrouillonPhaos: 0,
                statutExpedition: 'livre',
              }
            : item,
        ),
      );

      setFeedback({
        type: 'success',
        text:
          res.message ||
          `Rapprochement validé (0 anomalie) pour ${selectedItem.referenceDolibarr} : brouillon et transit soldés à 0, stock décrémenté dans Dolibarr et produits passés en stock.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: getErrorMessage(
          err,
          'Échec de la validation du rapprochement de livraison.',
        ),
      });
    } finally {
      setValidating(false);
    }
  }

  async function handleDeclarerAnomalie() {
    if (!selectedItem || declaringDiscrepancy) return;
    if (!motifAnomalie.trim()) {
      setFeedback({
        type: 'error',
        text: 'Veuillez renseigner un motif obligatoire pour déclarer l’anomalie d’écart de stock.',
      });
      return;
    }

    setDeclaringDiscrepancy(true);
    setFeedback(null);

    try {
      const res = await ordersApi.declarerAnomalieLivraison(
        selectedItem.expeditionId,
        {
          motif: motifAnomalie.trim(),
          quantite_constatee: quantiteBlEffective,
          commentaire: commentaireAnomalie.trim() || undefined,
        },
      );

      const alerteInfo = res.data?.alerte;
      setMotifAnomalie('');
      setCommentaireAnomalie('');

      setFeedback({
        type: 'success',
        text:
          res.message ||
          `Anomalie ECART_LIVRAISON_COMMANDE enregistrée (gravité grave, couleur rouge${alerteInfo ? `, risque ${alerteInfo.score_risque}/100` : ''}). Aucun mouvement de stock automatique n’a été appliqué.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: getErrorMessage(
          err,
          'Erreur lors de la déclaration de l’anomalie de livraison.',
        ),
      });
    } finally {
      setDeclaringDiscrepancy(false);
    }
  }

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            to="/admin/commandes"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Retour à la gestion des commandes
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
            Rapprochement BL Dolibarr vs Brouillon PHAOS
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Vérifiez la cohérence stricte (0 anomalie) entre le Bon de livraison Dolibarr et le
            brouillon PHAOS, ou déclarez une anomalie d'écart de stock.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void chargerRapprochements()}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualiser
        </button>
      </header>

      {feedback ? (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      {errorMsg ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          {errorMsg}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <aside className="space-y-2.5 xl:col-span-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Expéditions / BL à rapprocher ({items.length})
          </h2>
          {loading && items.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              Chargement des dossiers…
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
              Aucun dossier de livraison en attente de rapprochement.
            </div>
          ) : (
            items.map((item) => {
              const active = item.expeditionId === selectedItem?.expeditionId;
              return (
                <button
                  key={item.expeditionId}
                  type="button"
                  onClick={() => {
                    setSelectedId(item.expeditionId);
                    setFeedback(null);
                  }}
                  className={`w-full rounded-2xl border p-4 text-left transition ${
                    active
                      ? 'border-emerald-600 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/20'
                      : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                      {item.referenceDolibarr}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      BL : {item.bonLivraisonRef || 'N/A'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Brouillon PHAOS :{' '}
                    <strong className="font-mono text-slate-800 dark:text-slate-200">
                      {item.quantiteBrouillonPhaos}
                    </strong>{' '}
                    • Statut : {item.statutExpedition}
                  </p>
                </button>
              );
            })
          )}
        </aside>

        <section className="space-y-5 xl:col-span-8">
          {!selectedItem ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
              Sélectionnez une expédition pour comparer le Bon de livraison Dolibarr et le
              brouillon PHAOS.
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-lg font-extrabold text-slate-900 dark:text-white">
                        {selectedItem.referenceDolibarr}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-200">
                        <FileCheck2 className="h-3.5 w-3.5" />
                        BL : {selectedItem.bonLivraisonRef || 'En attente'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Bon de commande :{' '}
                      <strong className="font-mono text-slate-800 dark:text-slate-200">
                        {selectedItem.bonCommandeRef || '—'}
                      </strong>
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={!zeroAnomalie || validating}
                    onClick={() => void handleValiderNominal()}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {validating ? 'Validation en cours…' : 'Valider'}
                  </button>
                </div>

                <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
                    <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800/80 dark:text-slate-300">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Quantité commandée</th>
                        <th className="px-4 py-3 font-semibold">
                          Quantité Bon de livraison (BL) Dolibarr
                        </th>
                        <th className="px-4 py-3 font-semibold">
                          Quantité brouillon PHAOS
                        </th>
                        <th className="px-4 py-3 font-semibold">Écart / Cohérence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-slate-900">
                      <tr>
                        <td className="px-4 py-3 font-mono text-sm font-bold text-slate-900 dark:text-white">
                          {selectedItem.quantiteCommandee}
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            min={0}
                            aria-label="Quantité Bon de livraison Dolibarr"
                            value={quantiteBlEffective}
                            onChange={(e) => {
                              const val = Math.max(
                                0,
                                Number.parseInt(e.target.value || '0', 10) || 0,
                              );
                              setQuantitesBlSaisies((prev) => ({
                                ...prev,
                                [selectedItem.expeditionId]: val,
                              }));
                            }}
                            className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          />
                        </td>
                        <td className="px-4 py-3 font-mono text-sm font-bold text-amber-700 dark:text-amber-300">
                          {quantiteBrouillonEffective}
                        </td>
                        <td className="px-4 py-3">
                          {zeroAnomalie ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200">
                              <CheckCircle2 className="h-3.5 w-3.5" />0 anomalie (cohérence stricte)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800 dark:bg-rose-950/70 dark:text-rose-200">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Écart : {ecartQuantite > 0 ? `+${ecartQuantite}` : ecartQuantite}
                            </span>
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Bloc déclaration d'anomalie d'écart de stock */}
                {!zeroAnomalie ? (
                  <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/60 p-4 dark:border-rose-900/60 dark:bg-rose-950/20">
                    <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-rose-800 dark:text-rose-300">
                      <Siren className="h-4 w-4" />
                      Déclarer une anomalie d'écart de livraison
                    </div>
                    <p className="mt-1 text-xs text-rose-900/80 dark:text-rose-200/80">
                      Quantité constatée :{' '}
                      <strong className="font-mono">{quantiteBlEffective}</strong> • Brouillon
                      PHAOS :{' '}
                      <strong className="font-mono">{quantiteBrouillonEffective}</strong> • Écart :{' '}
                      <strong className="font-mono">
                        {ecartQuantite > 0 ? `+${ecartQuantite}` : ecartQuantite}
                      </strong>
                      . Aucun mouvement de stock automatique n'est appliqué tant que le litige
                      n'est pas instruit.
                    </p>

                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="motif-anomalie-input"
                          className="block text-xs font-bold text-slate-800 dark:text-slate-200"
                        >
                          Motif obligatoire *
                        </label>
                        <input
                          id="motif-anomalie-input"
                          type="text"
                          value={motifAnomalie}
                          onChange={(e) => setMotifAnomalie(e.target.value)}
                          placeholder="Ex. Manquant de 2 unités au déchargement"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="commentaire-anomalie-input"
                          className="block text-xs font-bold text-slate-800 dark:text-slate-200"
                        >
                          Commentaire (optionnel)
                        </label>
                        <input
                          id="commentaire-anomalie-input"
                          type="text"
                          value={commentaireAnomalie}
                          onChange={(e) => setCommentaireAnomalie(e.target.value)}
                          placeholder="Précisions complémentaires sur le BL ou le terrain..."
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        disabled={!peutDeclarerAnomalie || declaringDiscrepancy}
                        onClick={() => void handleDeclarerAnomalie()}
                        className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Siren className="h-3.5 w-3.5" />
                        {declaringDiscrepancy
                          ? 'Déclaration en cours…'
                          : 'Déclarer l’anomalie'}
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/60">
                    <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                      <MapPin className="h-4 w-4 text-sky-600" />
                      GPS Départ (Chargement)
                    </div>
                    <p className="mt-1 font-mono text-slate-700 dark:text-slate-300">
                      {formatGps(
                        selectedItem.latitudeDepart,
                        selectedItem.longitudeDepart,
                        selectedItem.precisionGpsDepart,
                      )}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/60">
                    <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                      <MapPin className="h-4 w-4 text-emerald-600" />
                      GPS Arrivée (Livraison)
                    </div>
                    <p className="mt-1 font-mono text-slate-700 dark:text-slate-300">
                      {formatGps(
                        selectedItem.latitudeArrivee,
                        selectedItem.longitudeArrivee,
                        selectedItem.precisionGpsArrivee,
                      )}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <Camera className="h-4 w-4 text-slate-500" />
                    Photos de chargement ({selectedItem.photosChargement?.length ?? 0})
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2.5">
                    {(selectedItem.photosChargement ?? []).length === 0 ? (
                      <p className="text-xs text-slate-500">Aucune photo de chargement.</p>
                    ) : (
                      (selectedItem.photosChargement ?? []).map((p, idx) => {
                        const src = resolvePhotoSrc(p);
                        return (
                          <figure key={p.id || idx} className="w-24">
                            {src ? (
                              <img
                                src={src}
                                alt={p.legendaire || `Chargement ${idx + 1}`}
                                className="h-24 w-24 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                              />
                            ) : null}
                            <figcaption className="mt-1 truncate text-[11px] text-slate-500">
                              {p.legendaire || `Chargement #${idx + 1}`}
                            </figcaption>
                          </figure>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <Camera className="h-4 w-4 text-slate-500" />
                    Photos de livraison / récépissé (
                    {selectedItem.photosLivraison?.length ?? 0})
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2.5">
                    {(selectedItem.photosLivraison ?? []).length === 0 ? (
                      <p className="text-xs text-slate-500">Aucune photo de livraison.</p>
                    ) : (
                      (selectedItem.photosLivraison ?? []).map((p, idx) => {
                        const src = resolvePhotoSrc(p);
                        return (
                          <figure key={p.id || idx} className="w-24">
                            {src ? (
                              <img
                                src={src}
                                alt={p.legendaire || `Livraison ${idx + 1}`}
                                className="h-24 w-24 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                              />
                            ) : null}
                            <figcaption className="mt-1 truncate text-[11px] text-slate-500">
                              {p.legendaire || `Livraison #${idx + 1}`}
                            </figcaption>
                          </figure>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}