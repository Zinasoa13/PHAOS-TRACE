import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  inventaireApi,
  type ControleInventaireItem,
  type DecisionResolution,
} from '../services/inventaire.api';
import {
  VisionneusePreuvesModal,
  type PiecePreuveItem,
} from '../components/inventaire/VisionneusePreuvesModal';
import { CarteComparaisonGps } from '../components/inventaire/CarteComparaisonGps';
import Modal from '../components/ui/Modal';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';

export default function AnomaliesInventairePage() {
  const [controles, setControles] = useState<ControleInventaireItem[]>([]);
  const [filtreScore, setFiltreScore] = useState<'tous' | 'orange' | 'rouge'>('tous');
  const [filtreStatut, setFiltreStatut] = useState<'tous' | 'anomalie' | 'resolu'>('tous');
  const [recherche, setRecherche] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailCourant, setDetailCourant] = useState<ControleInventaireItem | null>(null);

  const [chargementListe, setChargementListe] = useState<boolean>(true);
  const [chargementDetail, setChargementDetail] = useState<boolean>(false);
  const [soumissionEnCours, setSoumissionEnCours] = useState<boolean>(false);

  const [erreur, setErreur] = useState<string | null>(null);
  const [messageSucces, setMessageSucces] = useState<string | null>(null);

  // Formulaire de résolution
  const [decision, setDecision] = useState<DecisionResolution>(
    'valide_apres_regularisation',
  );
  const [commentaire, setCommentaire] = useState<string>('');

  // Visionneuse HD
  const [visionneuseOuverte, setVisionneuseOuverte] = useState<boolean>(false);
  const [indexPreuveInitial, setIndexPreuveInitial] = useState<number>(0);
  const requeteListeId = useRef(0);

  const chargerListe = useCallback(async () => {
    const requeteId = ++requeteListeId.current;
    try {
      setChargementListe(true);
      setErreur(null);
      const data = await inventaireApi.listerControles(
        filtreScore === 'tous' ? undefined : { score_risque: filtreScore },
      );
      if (requeteId !== requeteListeId.current) return;
      setControles(data);
      if (!data.length) {
        setSelectedId(null);
        setDetailCourant(null);
      } else {
        setSelectedId(null);
        setDetailCourant(null);
      }
    } catch (err: unknown) {
      if (requeteId !== requeteListeId.current) return;
      setErreur(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les anomalies d’inventaire.',
      );
    } finally {
      if (requeteId === requeteListeId.current) setChargementListe(false);
    }
  }, [filtreScore]);

  useEffect(() => {
    chargerListe();
    return () => { requeteListeId.current += 1; };
  }, [chargerListe]);

  useEffect(() => {
    if (!selectedId) {
      setDetailCourant(null);
      return;
    }

    let actif = true;
    setChargementDetail(true);
    setMessageSucces(null);

    inventaireApi
      .obtenirControle(selectedId)
      .then((detail: ControleInventaireItem) => {
        if (!actif) return;
        setDetailCourant(detail);
        setCommentaire(detail.commentaire_resolution || '');
        if (
          detail.decision_resolution === 'valide_apres_regularisation' ||
          detail.decision_resolution === 'rejete'
        ) {
          setDecision(detail.decision_resolution);
        } else {
          setDecision('valide_apres_regularisation');
        }
      })
      .catch((err: unknown) => {
        if (!actif) return;
        setErreur(
          err instanceof Error
            ? err.message
            : 'Erreur lors du chargement du dossier.',
        );
      })
      .finally(() => {
        if (actif) setChargementDetail(false);
      });

    return () => {
      actif = false;
    };
  }, [selectedId]);

  const preuves: PiecePreuveItem[] = useMemo(
    () => detailCourant?.piecesPreuve ?? [],
    [detailCourant],
  );

  const controlesFiltres = useMemo(() => controles.filter((item) => {
    if (filtreStatut !== 'tous' && item.statut !== filtreStatut) return false;
    const texte = recherche.trim().toLowerCase();
    return !texte || `${item.entrepot?.nom ?? ''} ${item.lieu_entrepot ?? ''} ${item.nom_responsable ?? ''} ${item.id}`.toLowerCase().includes(texte);
  }), [controles, filtreStatut, recherche]);

  const ouvrirVisionneuse = (index: number) => {
    setIndexPreuveInitial(index);
    setVisionneuseOuverte(true);
  };

  const handleResoudre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailCourant) return;

    if (!commentaire.trim()) {
      setErreur('Veuillez saisir un compte-rendu d’investigation avant de clôturer.');
      return;
    }

    try {
      setSoumissionEnCours(true);
      setErreur(null);
      setMessageSucces(null);

      const misAJour = await inventaireApi.resoudreAnomalie(detailCourant.id, {
        decision,
        commentaire: commentaire.trim(),
      });

      setDetailCourant(misAJour);
      setControles((prev) =>
        prev.map((item) => (item.id === misAJour.id ? { ...item, ...misAJour } : item)),
      );
      setMessageSucces(
        'Anomalie traitée et clôturée : statut passé à "résolu" et historique enregistré.',
      );
    } catch (err: unknown) {
      setErreur(
        err instanceof Error
          ? err.message
          : 'Échec de la clôture de l’anomalie.',
      );
    } finally {
      setSoumissionEnCours(false);
    }
  };

  const renderBadgeRisque = (score: string) => {
    if (score === 'rouge') {
      return (
        <span className="inline-flex items-center rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800">
          Rouge — Majeur
        </span>
      );
    }
    if (score === 'orange') {
      return (
        <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
          Orange — Mineur
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
        Vert — Conforme
      </span>
    );
  };

  const renderBadgeStatut = (statut: string) => {
    if (statut === 'resolu') {
      return (
        <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
          Résolu
        </span>
      );
    }
    if (statut === 'anomalie') {
      return (
        <span className="inline-flex items-center rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
          Anomalie
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
        {statut}
      </span>
    );
  };

  return (
    <WorkspaceLayout tag="· COOKTRACE — Anomalies inventaire">
    <div className="section-page anomaly-page">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* En-tête */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div>
            <h1 className="text-xl font-bold text-gray-900">
              Traitement des Anomalies d’Inventaire (Superadmin)
            </h1>
            <p className="text-sm text-gray-500">
              Inspection des preuves photo HD, comparaison GPS entrepôt et clôture des dossiers à risque Orange / Rouge.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {(['tous', 'rouge', 'orange'] as const).map((filtre) => (
              <button
                key={filtre}
                type="button"
                onClick={() => setFiltreScore(filtre)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  filtreScore === filtre
                    ? 'bg-slate-900 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {filtre === 'tous'
                  ? 'Tous (Orange & Rouge)'
                  : filtre === 'rouge'
                    ? 'Risque Rouge'
                    : 'Risque Orange'}
              </button>
            ))}
            <button
              type="button"
              onClick={chargerListe}
              className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              Actualiser
            </button>
          </div>
          <div className="filter-grid" style={{ width: '100%' }}>
            <label className="field">Rechercher<input className="anomaly-filter-input" value={recherche} onChange={(event) => setRecherche(event.target.value)} placeholder="Lieu, responsable, identifiant" /></label>
            <label className="field">Statut<select className="anomaly-filter-input" value={filtreStatut} onChange={(event) => setFiltreStatut(event.target.value as typeof filtreStatut)}><option value="tous">Tous les statuts</option><option value="anomalie">Ouvertes</option><option value="resolu">Résolues</option></select></label>
          </div>
        </div>

        {erreur && (
          <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
            {erreur}
          </div>
        )}

        {messageSucces && (
          <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            {messageSucces}
          </div>
        )}

        {/* Grille principale : Liste à gauche, Investigation à droite */}
        <div className="grid grid-cols-1 gap-6">
          {/* Liste des anomalies */}
          <div className="lg:col-span-5 rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
            <div className="border-b border-gray-100 px-4 py-3 bg-gray-50 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-600">
                Inventaires signalés ({controlesFiltres.length})
              </span>
            </div>

            {chargementListe ? (
              <div className="p-6 text-center text-sm text-gray-500">
                Chargement des anomalies...
              </div>
            ) : controlesFiltres.length === 0 ? (
              <div className="p-6 text-center text-sm text-gray-500">
                Aucune anomalie d’inventaire trouvée pour ce filtre.
              </div>
            ) : (
              <div className="divide-y divide-gray-100 max-h-[75vh] overflow-y-auto">
                {controlesFiltres.map((item) => {
                  const estSelectionne = item.id === selectedId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full text-left p-4 transition ${
                        estSelectionne
                          ? 'bg-slate-900 text-white'
                          : 'hover:bg-gray-50 text-gray-900'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm truncate">
                          {item.entrepot?.nom || item.lieu_entrepot}
                        </span>
                        {renderBadgeRisque(item.score_risque)}
                      </div>

                      <div className="mt-1.5 flex items-center justify-between text-xs opacity-80">
                        <span>Responsable : {item.nom_responsable}</span>
                        {renderBadgeStatut(item.statut)}
                      </div>

                      <p className="mt-1.5 text-xs opacity-70">
                        Soumis le{' '}
                        {new Date(item.date_creation).toLocaleString('fr-FR')}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Panneau d'investigation et résolution */}
          {selectedId && <Modal title="Dossier d’investigation de l’anomalie" onClose={() => setSelectedId(null)} size="wide" className="anomaly-modal">
          <div className="space-y-6">
            {chargementDetail ? (
              <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 shadow-sm">
                Chargement du dossier d’investigation...
              </div>
            ) : !detailCourant ? (
              <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 shadow-sm">
                Sélectionnez un inventaire dans la liste pour inspecter les photos, la carte GPS et clôturer l’anomalie.
              </div>
            ) : (
              <>
                {/* Informations générales */}
                <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs text-gray-400">
                        ID: {detailCourant.id}
                      </span>
                      <h2 className="text-lg font-bold text-gray-900">
                        {detailCourant.entrepot?.nom || detailCourant.lieu_entrepot}
                      </h2>
                    </div>
                    <div className="flex items-center gap-2">
                      {renderBadgeRisque(detailCourant.score_risque)}
                      {renderBadgeStatut(detailCourant.statut)}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-gray-700 pt-2 border-t border-gray-100">
                    <div>
                      <span className="font-semibold">Responsable :</span>{' '}
                      {detailCourant.nom_responsable}
                    </div>
                    <div>
                      <span className="font-semibold">Contact :</span>{' '}
                      {detailCourant.contact_responsable || '—'}
                    </div>
                    <div>
                      <span className="font-semibold">Type de contrôle :</span>{' '}
                      {detailCourant.type_controle}
                    </div>
                    <div>
                      <span className="font-semibold">Date réception :</span>{' '}
                      {new Date(detailCourant.date_creation).toLocaleString('fr-FR')}
                    </div>
                  </div>
                </div>

                {/* Pièces de preuve photo HD */}
                <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-gray-900">
                      Pièces de preuve photographiques ({preuves.length})
                    </h3>
                    {preuves.length > 0 && (
                      <button
                        type="button"
                        onClick={() => ouvrirVisionneuse(0)}
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Ouvrir la visionneuse HD
                      </button>
                    )}
                  </div>

                  {preuves.length === 0 ? (
                    <p className="text-xs text-red-600 font-medium">
                      Aucune pièce justificative enregistrée pour ce contrôle.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {preuves.map((preuve, idx) => (
                        <button
                          key={preuve.id}
                          type="button"
                          onClick={() => ouvrirVisionneuse(idx)}
                          className="group relative aspect-video overflow-hidden rounded-lg border border-gray-200 bg-gray-100 text-left"
                        >
                          <img
                            src={preuve.url_fichier}
                            alt={`Preuve ${idx + 1}`}
                            className="h-full w-full object-cover group-hover:scale-105 transition"
                          />
                          <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white">
                            HD #{idx + 1}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Comparaison cartographique GPS */}
                <CarteComparaisonGps
                  positionCapture={{
                    latitude: detailCourant.latitude,
                    longitude: detailCourant.longitude,
                    libelle: 'Relevé mobile',
                  }}
                  positionEntrepot={{
                    latitude: detailCourant.entrepot?.latitude,
                    longitude: detailCourant.entrepot?.longitude,
                    libelle:
                      detailCourant.entrepot?.nom || detailCourant.lieu_entrepot,
                  }}
                />

                {/* Historique si déjà clôturé */}
                {detailCourant.statut === 'resolu' && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs text-emerald-950 space-y-1">
                    <p className="font-bold">
                      Historique de régularisation enregistré
                    </p>
                    <p>
                      <span className="font-semibold">Décision :</span>{' '}
                      {detailCourant.decision_resolution || '—'}
                    </p>
                    <p>
                      <span className="font-semibold">Clôturé par :</span>{' '}
                      {detailCourant.resolu_par || 'Superadmin'}
                      {detailCourant.date_resolution
                        ? ` le ${new Date(detailCourant.date_resolution).toLocaleString('fr-FR')}`
                        : ''}
                    </p>
                    {detailCourant.commentaire_resolution && (
                      <p className="pt-1 italic">
                        « {detailCourant.commentaire_resolution} »
                      </p>
                    )}
                  </div>
                )}

                {/* Formulaire de résolution */}
                <form
                  onSubmit={handleResoudre}
                  className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4"
                >
                  <h3 className="text-sm font-bold text-gray-900">
                    Décision et clôture de l’anomalie
                  </h3>

                  <div>
                    <label
                      htmlFor="decision-resolution"
                      className="block text-xs font-semibold text-gray-700 mb-1"
                    >
                      Décision de traitement
                    </label>
                    <select
                      id="decision-resolution"
                      value={decision}
                      onChange={(e) =>
                        setDecision(e.target.value as DecisionResolution)
                      }
                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-slate-900 focus:outline-none"
                    >
                      <option value="valide_apres_regularisation">
                        Validé après régularisation
                      </option>
                      <option value="rejete">Rejeté</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="commentaire-investigation"
                      className="block text-xs font-semibold text-gray-700 mb-1"
                    >
                      Compte-rendu d’investigation et commentaires
                    </label>
                    <textarea
                      id="commentaire-investigation"
                      rows={4}
                      value={commentaire}
                      onChange={(e) => setCommentaire(e.target.value)}
                      placeholder="Décrivez les vérifications effectuées (écart GPS justifié, photos conformes, régularisation stock...)"
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={soumissionEnCours}
                      className="rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
                    >
                      {soumissionEnCours
                        ? 'Clôture en cours...'
                        : 'Traiter et clôturer l’anomalie'}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
          </Modal>}
        </div>
      </div>

      {/* Visionneuse photo HD */}
      <VisionneusePreuvesModal
        ouvert={visionneuseOuverte}
        preuves={preuves}
        indexInitial={indexPreuveInitial}
        onFermer={() => setVisionneuseOuverte(false)}
      />
    </div>
    </WorkspaceLayout>
  );
}
