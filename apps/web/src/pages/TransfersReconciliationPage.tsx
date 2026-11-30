import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { authenticatedFetch } from '../services/api-client';
import { transfersService } from '../services/transfers.service';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import { TransferArbitrationPanel } from '../components/transfers/TransferArbitrationPanel';
import { CheckCircle2, ShieldAlert } from 'lucide-react';

export interface TransferEvidenceItem {
  url: string;
  label?: string;
}

export interface TransferWarehouseSummary {
  id: string;
  code?: string;
  nom: string;
  region?: string | null;
  commune?: string | null;
}

export interface TransferReconciliationRecord {
  id: string;
  reference?: string;
  statut: string;
  entrepot_source_id: string;
  entrepot_destination_id: string;
  entrepotSource?: TransferWarehouseSummary | null;
  entrepotDestination?: TransferWarehouseSummary | null;
  quantite_expediee: number;
  quantite_recue: number;
  quantite_brouillon_deduction?: number;
  latitude_expedition?: number | null;
  longitude_expedition?: number | null;
  date_expedition?: string | null;
  latitude_reception?: number | null;
  longitude_reception?: number | null;
  date_reception?: string | null;
  date_validation?: string | null;
  photos_chargement?: string[] | null;
  photo_bon_enlevement?: string | null;
  photos_dechargement?: string[] | null;
  produits_recus_ids?: string[] | null;
  motif_anomalie?: string | null;
  commentaire_resolution?: string | null;
  proces_verbal_regularisation?: string | null;
  valide_par?: string | null;
  date_creation?: string;
}

function extraireMessageErreur(body: unknown, fallback: string): string {
  if (!body || typeof body !== 'object') return fallback;
  const record = body as Record<string, unknown>;
  if (Array.isArray(record.message)) {
    const items = record.message.map((item) => String(item)).filter(Boolean);
    return items.length > 0 ? items.join(' • ') : fallback;
  }
  if (typeof record.message === 'string' && record.message.trim()) {
    return record.message.trim();
  }
  if (typeof record.error === 'string' && record.error.trim()) {
    return record.error.trim();
  }
  return fallback;
}

function formaterDate(dateIso?: string | null): string {
  if (!dateIso) return '—';
  const parsed = new Date(dateIso);
  if (Number.isNaN(parsed.getTime())) return dateIso;
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}

function formaterGps(lat?: number | null, lng?: number | null): string {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    Number.isNaN(lat) ||
    Number.isNaN(lng)
  ) {
    return 'Coordonnées non renseignées';
  }
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

export const TransfersReconciliationPage: React.FC = () => {
  const [transferts, setTransferts] = useState<TransferReconciliationRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState<boolean>(false);
  const [submittingAction, setSubmittingAction] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [filtreStatut, setFiltreStatut] = useState<string>('tous');

  const [commentaireResolution, setCommentaireResolution] = useState<string>('');
  const [motifAnomalie, setMotifAnomalie] = useState<string>('');
  const [anomalieModalOuverte, setAnomalieModalOuverte] = useState<boolean>(false);

  const chargerTransferts = useCallback(
    async (preferredId?: string | null, filtreChoisi?: string) => {
      setLoadingList(true);
      setErrorMessage(null);
      try {
        const statutCible = filtreChoisi !== undefined ? filtreChoisi : filtreStatut;
        const queryParam = statutCible === 'tous' ? '' : `?statut=${encodeURIComponent(statutCible)}`;
        const response = await authenticatedFetch(`/api/v1/transfers${queryParam}`, {
          method: 'GET',
        });
        const data = await response.json().catch(() => null);

        if (!response.ok) {
          throw new Error(
            extraireMessageErreur(
              data,
              'Impossible de charger les dossiers de transfert.',
            ),
          );
        }

        const liste: TransferReconciliationRecord[] = Array.isArray(data)
          ? data
          : Array.isArray(data?.items)
            ? data.items
            : Array.isArray(data?.data)
              ? data.data
              : [];

        setTransferts(liste);

        const cible = preferredId ?? selectedId;
        if (liste.length === 0) {
          setSelectedId(null);
        } else if (cible && liste.some((item) => item.id === cible)) {
          setSelectedId(cible);
        } else {
          setSelectedId(liste[0].id);
        }
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Erreur inattendue lors du chargement des transferts.',
        );
      } finally {
        setLoadingList(false);
      }
    },
    [selectedId, filtreStatut],
  );

  useEffect(() => {
    void chargerTransferts();
  }, []);

  const handleChangerFiltre = (nouveauStatut: string) => {
    setFiltreStatut(nouveauStatut);
    void chargerTransferts(null, nouveauStatut);
  };

  const transfertActif = useMemo(
    () => transferts.find((t) => t.id === selectedId) ?? null,
    [transferts, selectedId],
  );

  const ecartCalcule = useMemo(() => {
    if (!transfertActif) return 0;
    const exp = Number(transfertActif.quantite_expediee ?? 0);
    const rec = Number(transfertActif.quantite_recue ?? 0);
    return rec - exp;
  }, [transfertActif]);

  const estConforme = transfertActif !== null && ecartCalcule === 0;

  useEffect(() => {
    setCommentaireResolution(transfertActif?.commentaire_resolution ?? '');
    setMotifAnomalie(transfertActif?.motif_anomalie ?? '');
    setAnomalieModalOuverte(false);
  }, [transfertActif?.id]);

  const photosExpedition = useMemo<TransferEvidenceItem[]>(() => {
    if (!transfertActif) return [];
    const items: TransferEvidenceItem[] = [];
    for (const [index, url] of (transfertActif.photos_chargement ?? []).entries()) {
      if (url) {
        items.push({ url, label: `Chargement #${index + 1}` });
      }
    }
    if (transfertActif.photo_bon_enlevement) {
      items.push({
        url: transfertActif.photo_bon_enlevement,
        label: "Bon d'enlèvement",
      });
    }
    return items;
  }, [transfertActif]);

  const photosReception = useMemo<TransferEvidenceItem[]>(() => {
    if (!transfertActif) return [];
    return (transfertActif.photos_dechargement ?? [])
      .filter((url): url is string => Boolean(url))
      .map((url, index) => ({
        url,
        label: `Déchargement #${index + 1}`,
      }));
  }, [transfertActif]);

  const handleValiderTransfert = async () => {
    if (!transfertActif || !estConforme) return;
    setSubmittingAction(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      await transfersService.validateTransfer(
        transfertActif.id,
        commentaireResolution.trim() || undefined,
      );

      setSuccessMessage(
        `Transfert ${transfertActif.reference ?? '#' + transfertActif.id.slice(-6).toUpperCase()} validé avec succès : stocks source et destination mis à jour, unités sorties du transit.`,
      );
      await chargerTransferts(null);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la validation du transfert.',
      );
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleDeclarerAnomalie = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transfertActif || estConforme) return;

    const motifNettoye = motifAnomalie.trim();
    if (!motifNettoye) {
      setErrorMessage("Veuillez renseigner le motif de l'anomalie d'écart.");
      return;
    }

    setSubmittingAction(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      await transfersService.declareTransferAnomaly(transfertActif.id, {
        motif: motifNettoye,
        commentaire: commentaireResolution.trim() || undefined,
      });

      setAnomalieModalOuverte(false);
      setSuccessMessage(
        `Anomalie d'écart (écart : ${ecartCalcule > 0 ? `+${ecartCalcule}` : ecartCalcule}) déclarée pour le transfert ${transfertActif.reference ?? transfertActif.id}. Alerte officielle et notification prioritaire Superadmin générées.`,
      );
      await chargerTransferts(null);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Erreur lors de la déclaration d'anomalie.",
      );
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleResolveAnomaly = async (payload: {
    proces_verbal_regularisation: string;
    quantite_retenue?: number;
    commentaire?: string;
  }) => {
    if (!transfertActif) return;
    setSubmittingAction(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      await transfersService.resolveTransferAnomaly(transfertActif.id, payload);
      setSuccessMessage(
        `Transfert ${transfertActif.reference ?? '#' + transfertActif.id.slice(-6).toUpperCase()} régularisé avec succès. Les stocks ont été ajustés et l'anomalie est clôturée.`,
      );
      await chargerTransferts(transfertActif.id);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la régularisation du transfert.',
      );
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleBlockTransfer = async (payload: {
    justification: string;
    commentaire?: string;
  }) => {
    if (!transfertActif) return;
    setSubmittingAction(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      await transfersService.blockTransfer(transfertActif.id, payload);
      setSuccessMessage(
        `Transfert ${transfertActif.reference ?? '#' + transfertActif.id.slice(-6).toUpperCase()} définitivement bloqué. Les unités sont verrouillées en litige et l'alerte est maintenue au registre des contentieux.`,
      );
      await chargerTransferts(transfertActif.id);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Erreur lors du blocage du transfert.',
      );
    } finally {
      setSubmittingAction(false);
    }
  };

  return (
    <WorkspaceLayout active="verif" tag="· Rapprochement des transferts">
      <div className="p-6 space-y-6 bg-slate-50 min-h-screen text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Rapprochement & Contrôle des Transferts
          </h1>
          <p className="text-sm text-slate-600">
            Revue des réceptions en brouillon (<code>reception_brouillon</code>), comparaison des quantités, preuves photo et horodatage GPS.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void chargerTransferts(selectedId)}
          disabled={loadingList || submittingAction}
          className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
        >
          {loadingList ? 'Actualisation...' : 'Actualiser la file'}
        </button>
      </header>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {errorMessage}
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {successMessage}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Liste des transferts et filtres */}
        <section className="lg:col-span-4 rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="border-b border-slate-200 px-4 py-3 flex items-center justify-between">
            <h2 className="font-semibold text-sm uppercase tracking-wider text-slate-700">
              Dossiers de transfert
            </h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800 border border-slate-200">
              {transferts.length}
            </span>
          </div>

          {/* Onglets de filtrage par statut */}
          <div className="p-2 border-b border-slate-200 bg-slate-50 flex flex-wrap gap-1">
            {[
              { id: 'tous', label: 'Tous' },
              { id: 'reception_brouillon', label: 'En attente' },
              { id: 'anomalie', label: 'Anomalies' },
              { id: 'bloque', label: 'Bloqués' },
              { id: 'valide', label: 'Validés' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleChangerFiltre(tab.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                  filtreStatut === tab.id
                    ? 'bg-orange-600 text-white shadow-xs'
                    : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {loadingList && transferts.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">Chargement des transferts...</div>
          ) : transferts.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">
              Aucun transfert trouvé pour le filtre « {filtreStatut} ».
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[70vh] overflow-y-auto">
              {transferts.map((item) => {
                const diff = Number(item.quantite_recue ?? 0) - Number(item.quantite_expediee ?? 0);
                const actif = item.id === selectedId;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full text-left px-4 py-3.5 transition ${
                        actif
                          ? 'bg-orange-50 border-l-4 border-orange-500'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-900">
                          {item.reference ?? item.id.slice(0, 8).toUpperCase()}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-2xs font-bold uppercase ${
                              item.statut === 'anomalie'
                                ? 'bg-red-100 text-red-800 border border-red-300'
                                : item.statut === 'bloque'
                                  ? 'bg-red-900 text-white'
                                  : item.statut === 'valide'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {item.statut}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                              diff === 0
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {diff === 0 ? '0' : diff > 0 ? `+${diff}` : diff}
                          </span>
                        </div>
                      </div>

                      <p className="mt-1 text-xs text-slate-600 truncate">
                        {item.entrepotSource?.nom ?? item.entrepot_source_id} →{' '}
                        {item.entrepotDestination?.nom ?? item.entrepot_destination_id}
                      </p>

                      <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
                        <span>
                          Exp. : <strong>{item.quantite_expediee}</strong>
                        </span>
                        <span>
                          Reçu : <strong>{item.quantite_recue}</strong>
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Panneau détaillé de rapprochement */}
        <section className="lg:col-span-8 space-y-6">
          {!transfertActif ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              Sélectionnez un transfert dans la liste de gauche pour inspecter les quantités, les coordonnées GPS et les preuves photo.
            </div>
          ) : (
            <>
              {/* En-tête du dossier actif */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-lg font-bold text-slate-900">
                      Dossier {transfertActif.reference ?? transfertActif.id}
                    </h2>
                    <span className="rounded-full bg-amber-100 px-3 py-0.5 text-xs font-semibold text-amber-900">
                      {transfertActif.statut}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    Source : <strong>{transfertActif.entrepotSource?.nom ?? transfertActif.entrepot_source_id}</strong>{' '}
                    — Destination : <strong>{transfertActif.entrepotDestination?.nom ?? transfertActif.entrepot_destination_id}</strong>
                  </p>
                </div>

                <div className="text-right text-xs text-slate-500">
                  <div>Déduction brouillon consignée :</div>
                  <div className="text-sm font-semibold text-slate-800">
                    {transfertActif.quantite_brouillon_deduction ?? transfertActif.quantite_recue} unité(s)
                  </div>
                </div>
              </div>

              {/* Tableau comparatif quantités */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="text-base font-semibold text-slate-900 mb-3">
                  Rapprochement des quantités
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-600">
                        <th className="py-2.5 px-3 font-medium">Quantité expédiée</th>
                        <th className="py-2.5 px-3 font-medium">Quantité reçue (brouillon)</th>
                        <th className="py-2.5 px-3 font-medium">Écart calculé</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="py-3 px-3 font-semibold text-slate-900">
                          {transfertActif.quantite_expediee}
                        </td>
                        <td className="py-3 px-3 font-semibold text-slate-900">
                          {transfertActif.quantite_recue}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ${
                              ecartCalcule === 0
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {ecartCalcule === 0
                              ? '0 (Conforme)'
                              : ecartCalcule > 0
                                ? `+${ecartCalcule}`
                                : ecartCalcule}
                          </span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Dates et positions GPS des deux opérations */}
                <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-100 text-sm">
                  <div className="rounded-lg bg-slate-50 p-3.5 border border-slate-200/70">
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Expédition (Départ)
                    </div>
                    <div className="mt-1.5 text-slate-800">
                      <span className="font-medium">Date :</span>{' '}
                      {formaterDate(transfertActif.date_expedition)}
                    </div>
                    <div className="mt-1 text-slate-700 font-mono text-xs">
                      <span className="font-sans font-medium text-slate-800">GPS :</span>{' '}
                      {formaterGps(
                        transfertActif.latitude_expedition,
                        transfertActif.longitude_expedition,
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg bg-slate-50 p-3.5 border border-slate-200/70">
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Réception (Arrivée brouillon)
                    </div>
                    <div className="mt-1.5 text-slate-800">
                      <span className="font-medium">Date :</span>{' '}
                      {formaterDate(transfertActif.date_reception)}
                    </div>
                    <div className="mt-1 text-slate-700 font-mono text-xs">
                      <span className="font-sans font-medium text-slate-800">GPS :</span>{' '}
                      {formaterGps(
                        transfertActif.latitude_reception,
                        transfertActif.longitude_reception,
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Comparaison visuelle côte à côte des photos */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="text-base font-semibold text-slate-900 mb-4">
                  Preuves photographiques (Expédition vs Réception)
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Colonne photos expédition */}
                  <div>
                    <h4 className="text-sm font-semibold text-slate-700 mb-2.5">
                      Photos d'expédition ({photosExpedition.length})
                    </h4>
                    {photosExpedition.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                        Aucune photo d'expédition enregistrée.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {photosExpedition.map((photo, idx) => (
                          <figure
                            key={`${photo.url}-${idx}`}
                            className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50"
                          >
                            <a href={photo.url} target="_blank" rel="noreferrer">
                              <img
                                src={photo.url}
                                alt={photo.label ?? `Photo expédition ${idx + 1}`}
                                className="h-40 w-full object-cover"
                              />
                            </a>
                            <figcaption className="px-2.5 py-1.5 text-xs font-medium text-slate-600 truncate">
                              {photo.label ?? `Expédition ${idx + 1}`}
                            </figcaption>
                          </figure>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Colonne photos réception */}
                  <div>
                    <h4 className="text-sm font-semibold text-slate-700 mb-2.5">
                      Photos de réception ({photosReception.length})
                    </h4>
                    {photosReception.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                        Aucune photo de déchargement enregistrée.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {photosReception.map((photo, idx) => (
                          <figure
                            key={`${photo.url}-${idx}`}
                            className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50"
                          >
                            <a href={photo.url} target="_blank" rel="noreferrer">
                              <img
                                src={photo.url}
                                alt={photo.label ?? `Photo réception ${idx + 1}`}
                                className="h-40 w-full object-cover"
                              />
                            </a>
                            <figcaption className="px-2.5 py-1.5 text-xs font-medium text-slate-600 truncate">
                              {photo.label ?? `Réception ${idx + 1}`}
                            </figcaption>
                          </figure>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Arbitrage Superadmin : Panneau d'arbitrage si dossier en anomalie, bloqué ou régularisé */}
              {transfertActif.statut === 'anomalie' ||
              transfertActif.statut === 'bloque' ||
              (transfertActif.statut === 'valide' &&
                transfertActif.proces_verbal_regularisation) ? (
                <TransferArbitrationPanel
                  transfert={transfertActif as any}
                  onResolve={handleResolveAnomaly}
                  onBlock={handleBlockTransfer}
                  isSubmitting={submittingAction}
                />
              ) : null}

              {/* Décision Superadmin & boutons conditionnels si réception en brouillon */}
              {transfertActif.statut === 'reception_brouillon' && (
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                  <div>
                    <label
                      htmlFor="commentaire-resolution"
                      className="block text-sm font-medium text-slate-700 mb-1"
                    >
                      Commentaire de contrôle (optionnel)
                    </label>
                    <input
                      id="commentaire-resolution"
                      type="text"
                      value={commentaireResolution}
                      onChange={(e) => setCommentaireResolution(e.target.value)}
                      placeholder="Observation ou instruction du Superadmin..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                    {estConforme ? (
                      <button
                        type="button"
                        onClick={() => void handleValiderTransfert()}
                        disabled={submittingAction}
                        className="px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {submittingAction ? 'Validation en cours...' : 'Valider le transfert'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAnomalieModalOuverte((prev) => !prev)}
                        disabled={submittingAction}
                        className="px-5 py-2.5 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-50"
                      >
                        Déclarer une anomalie d'écart
                      </button>
                    )}
                  </div>

                  {!estConforme && anomalieModalOuverte && (
                    <form
                      onSubmit={handleDeclarerAnomalie}
                      className="mt-4 rounded-lg border border-red-200 bg-red-50/70 p-4 space-y-3"
                    >
                      <div className="text-sm font-semibold text-red-900">
                        Déclaration d'anomalie d'écart (Écart constaté :{' '}
                        {ecartCalcule > 0 ? `+${ecartCalcule}` : ecartCalcule})
                      </div>
                      <div>
                        <label
                          htmlFor="motif-anomalie"
                          className="block text-xs font-medium text-red-900 mb-1"
                        >
                          Motif de l'anomalie (obligatoire)
                        </label>
                        <textarea
                          id="motif-anomalie"
                          rows={3}
                          required
                          value={motifAnomalie}
                          onChange={(e) => setMotifAnomalie(e.target.value)}
                          placeholder="Précisez la cause de l'écart entre quantité expédiée et quantité reçue..."
                          className="w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-red-500 focus:outline-none"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setAnomalieModalOuverte(false)}
                          className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Annuler
                        </button>
                        <button
                          type="submit"
                          disabled={submittingAction}
                          className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
                        >
                          {submittingAction ? 'Enregistrement...' : "Confirmer l'anomalie"}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Si validé nominalement (écart 0, sans arbitrage) */}
              {transfertActif.statut === 'valide' &&
                !transfertActif.proces_verbal_regularisation && (
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-5 shadow-sm flex items-center gap-3">
                    <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                    <div>
                      <h4 className="text-sm font-bold text-emerald-900">
                        Transfert validé nominalement (Conforme)
                      </h4>
                      <p className="text-xs text-emerald-700 mt-0.5">
                        Ce dossier a été validé sans divergence. Les stocks source et destination
                        ont été mis à jour et les unités sont en stock dans l'entrepôt récepteur.
                      </p>
                    </div>
                  </div>
                )}
            </>
          )}
        </section>
      </div>
    </div>
  </WorkspaceLayout>
  );
};

export default TransfersReconciliationPage;