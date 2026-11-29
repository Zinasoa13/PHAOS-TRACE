import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeftRight,
  CheckCircle,
  AlertOctagon,
  RefreshCw,
  Search,
  Filter,
  Package,
  Building2,
  Calendar,
  AlertTriangle,
  Scale,
  Check,
  X,
  FileCheck2,
} from 'lucide-react';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import Modal from '../components/ui/Modal';
import {
  transfersService,
  type TransfertItem,
} from '../services/transfers.service';
import { TransferComparisonTable } from '../components/transfers/TransferComparisonTable';
import { TransferEvidenceCompare } from '../components/transfers/TransferEvidenceCompare';

export default function TransfersReconciliationPage() {
  const [transferts, setTransferts] = useState<TransfertItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [transfertDetail, setTransfertDetail] = useState<TransfertItem | null>(null);

  const [filtreStatut, setFiltreStatut] = useState<string>('reception_brouillon');
  const [recherche, setRecherche] = useState<string>('');

  const [chargementListe, setChargementListe] = useState<boolean>(true);
  const [chargementDetail, setChargementDetail] = useState<boolean>(false);
  const [actionEnCours, setActionEnCours] = useState<boolean>(false);

  const [messageSucces, setMessageSucces] = useState<string | null>(null);
  const [messageErreur, setMessageErreur] = useState<string | null>(null);

  // Modales d'action
  const [modalValidationOuverte, setModalValidationOuverte] = useState<boolean>(false);
  const [modalAnomalieOuverte, setModalAnomalieOuverte] = useState<boolean>(false);

  // Formulaires
  const [commentaireValidation, setCommentaireValidation] = useState<string>('');
  const [motifAnomalie, setMotifAnomalie] = useState<string>('');
  const [commentaireAnomalie, setCommentaireAnomalie] = useState<string>('');

  // ── Chargement de la liste ──
  const chargerTransferts = useCallback(async () => {
    try {
      setChargementListe(true);
      setMessageErreur(null);
      const data = await transfersService.listerTransferts(
        filtreStatut === 'tous' ? undefined : { statut: filtreStatut },
      );
      setTransferts(data);

      if (data.length > 0) {
        // Préserver ou sélectionner le premier
        setSelectedId((prev) => (prev && data.some((t) => t.id === prev) ? prev : data[0].id));
      } else {
        setSelectedId(null);
        setTransfertDetail(null);
      }
    } catch (err: any) {
      setMessageErreur(
        err.message || 'Impossible de charger la liste des transferts.',
      );
    } finally {
      setChargementListe(false);
    }
  }, [filtreStatut]);

  useEffect(() => {
    chargerTransferts();
  }, [chargerTransferts]);

  // ── Chargement du détail du transfert sélectionné ──
  useEffect(() => {
    if (!selectedId) {
      setTransfertDetail(null);
      return;
    }

    let actif = true;
    const chargerDetail = async () => {
      try {
        setChargementDetail(true);
        const detail = await transfersService.obtenirTransfert(selectedId);
        if (actif) {
          setTransfertDetail(detail);
        }
      } catch (err: any) {
        if (actif) {
          setMessageErreur(
            err.message || 'Impossible de charger les détails du transfert sélectionné.',
          );
        }
      } finally {
        if (actif) setChargementDetail(false);
      }
    };

    chargerDetail();
    return () => {
      actif = false;
    };
  }, [selectedId]);

  // ── Filtrage de recherche ──
  const transfertsFiltres = useMemo(() => {
    if (!recherche.trim()) return transferts;
    const q = recherche.toLowerCase();
    return transferts.filter((t) => {
      const sourceNom = t.entrepotSource?.nom?.toLowerCase() || '';
      const destNom = t.entrepotDestination?.nom?.toLowerCase() || '';
      const idShort = t.id.toLowerCase();
      return sourceNom.includes(q) || destNom.includes(q) || idShort.includes(q);
    });
  }, [transferts, recherche]);

  // ── Compteurs de statut ──
  const stats = useMemo(() => {
    return {
      enAttente: transferts.filter((t) => t.statut === 'reception_brouillon').length,
      valides: transferts.filter((t) => t.statut === 'valide').length,
      anomalies: transferts.filter((t) => t.statut === 'anomalie').length,
    };
  }, [transferts]);

  // ── Écart du dossier actif ──
  const ecartActuel = useMemo(() => {
    if (!transfertDetail) return 0;
    const expedie = transfertDetail.quantite_expediee ?? 0;
    const recue = transfertDetail.quantite_recue ?? 0;
    return recue - expedie;
  }, [transfertDetail]);

  // ── Action : Valider le transfert ──
  const executerValidation = async () => {
    if (!transfertDetail) return;
    try {
      setActionEnCours(true);
      setMessageErreur(null);
      await transfersService.validerTransfert(
        transfertDetail.id,
        commentaireValidation.trim() || undefined,
      );
      setMessageSucces(
        `Transfert #${transfertDetail.id.slice(-6).toUpperCase()} validé avec succès. Les unités sont sorties du transit et intégrées au stock destination.`,
      );
      setModalValidationOuverte(false);
      setCommentaireValidation('');
      await chargerTransferts();
    } catch (err: any) {
      setMessageErreur(err.message || 'Erreur lors de la validation du transfert.');
    } finally {
      setActionEnCours(false);
    }
  };

  // ── Action : Déclarer une anomalie d'écart ──
  const executerDeclarationAnomalie = async () => {
    if (!transfertDetail) return;
    if (!motifAnomalie.trim()) {
      setMessageErreur("Le motif de l'anomalie est obligatoire.");
      return;
    }

    try {
      setActionEnCours(true);
      setMessageErreur(null);
      await transfersService.declarerAnomalie(
        transfertDetail.id,
        motifAnomalie.trim(),
        commentaireAnomalie.trim() || undefined,
      );
      setMessageSucces(
        `Anomalie déclarée pour le transfert #${transfertDetail.id.slice(-6).toUpperCase()}. Le transfert a été consigné au registre des anomalies.`,
      );
      setModalAnomalieOuverte(false);
      setMotifAnomalie('');
      setCommentaireAnomalie('');
      await chargerTransferts();
    } catch (err: any) {
      setMessageErreur(err.message || "Erreur lors de la déclaration d'anomalie.");
    } finally {
      setActionEnCours(false);
    }
  };

  const getBadgeStatut = (statut: string) => {
    switch (statut) {
      case 'reception_brouillon':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-xs font-bold">
            <Scale size={12} /> Réception brouillon
          </span>
        );
      case 'valide':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-xs font-bold">
            <CheckCircle size={12} /> Validé
          </span>
        );
      case 'anomalie':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-800 px-2.5 py-0.5 text-xs font-bold">
            <AlertOctagon size={12} /> Anomalie d'écart
          </span>
        );
      case 'en_transit':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 text-blue-800 px-2.5 py-0.5 text-xs font-medium">
            En transit
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-700 px-2.5 py-0.5 text-xs font-medium">
            {statut}
          </span>
        );
    }
  };

  return (
    <WorkspaceLayout
      active="verif"
      tag="· Rapprochement des transferts"
    >
      <div className="space-y-6">
        {/* ── En-tête principal & compteurs ── */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="text-blue-600" size={24} />
              <h1 className="text-xl font-bold text-slate-900">
                Rapprochement & contrôle de cohérence des transferts
              </h1>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              Mettez en vis-à-vis la quantité déclarée à l'expédition et celle constatée à l'arrivée (brouillon) pour valider ou déclarer une anomalie.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={chargerTransferts}
              disabled={chargementListe}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition disabled:opacity-50"
            >
              <RefreshCw size={14} className={chargementListe ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ── Messages alertes / succès ── */}
        {messageSucces && (
          <div className="flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-900 shadow-xs">
            <div className="flex items-center gap-2">
              <CheckCircle size={18} className="text-emerald-600 shrink-0" />
              <span>{messageSucces}</span>
            </div>
            <button
              onClick={() => setMessageSucces(null)}
              className="text-emerald-700 hover:text-emerald-900"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {messageErreur && (
          <div className="flex items-center justify-between rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-900 shadow-xs">
            <div className="flex items-center gap-2">
              <AlertTriangle size={18} className="text-rose-600 shrink-0" />
              <span>{messageErreur}</span>
            </div>
            <button
              onClick={() => setMessageErreur(null)}
              className="text-rose-700 hover:text-rose-900"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* ── Disposition principale 2 colonnes ── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* ── Colonne de gauche : Dossiers à examiner (4 colonnes) ── */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
              {/* Filtre par statut */}
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setFiltreStatut('reception_brouillon')}
                  className={`flex-1 rounded-md py-1.5 px-2 text-center transition ${
                    filtreStatut === 'reception_brouillon'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  À réconcilier
                  {stats.enAttente > 0 && (
                    <span className="ml-1.5 rounded-full bg-amber-500 text-white px-1.5 py-0.2 text-[10px] font-bold">
                      {stats.enAttente}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setFiltreStatut('valide')}
                  className={`flex-1 rounded-md py-1.5 px-2 text-center transition ${
                    filtreStatut === 'valide'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Validés
                </button>
                <button
                  type="button"
                  onClick={() => setFiltreStatut('anomalie')}
                  className={`flex-1 rounded-md py-1.5 px-2 text-center transition ${
                    filtreStatut === 'anomalie'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Anomalies
                </button>
                <button
                  type="button"
                  onClick={() => setFiltreStatut('tous')}
                  className={`flex-1 rounded-md py-1.5 px-2 text-center transition ${
                    filtreStatut === 'tous'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tous
                </button>
              </div>

              {/* Barre de recherche rapide */}
              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  placeholder="Rechercher par entrepôt, référence..."
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* Liste des dossiers */}
            <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Dossiers de transfert ({transfertsFiltres.length})
                </span>
              </div>

              <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
                {chargementListe ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    <RefreshCw size={20} className="animate-spin mx-auto mb-2 text-blue-500" />
                    Chargement des dossiers...
                  </div>
                ) : transfertsFiltres.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    <Package size={24} className="mx-auto mb-2 text-slate-300" />
                    Aucun transfert trouvé pour ce filtre
                  </div>
                ) : (
                  transfertsFiltres.map((t) => {
                    const estActif = selectedId === t.id;
                    const expedie = t.quantite_expediee ?? 0;
                    const recue = t.quantite_recue ?? 0;
                    const ecart = recue - expedie;

                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedId(t.id)}
                        className={`w-full text-left p-4 transition flex flex-col gap-2 ${
                          estActif
                            ? 'bg-blue-50/80 border-l-4 border-blue-600'
                            : 'hover:bg-slate-50 border-l-4 border-transparent'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-xs text-slate-800">
                            #{t.id.slice(-6).toUpperCase()}
                          </span>
                          {getBadgeStatut(t.statut)}
                        </div>

                        <div className="text-xs text-slate-600 flex items-center gap-1.5">
                          <Building2 size={13} className="text-slate-400 shrink-0" />
                          <span className="truncate font-medium text-slate-800">
                            {t.entrepotSource?.nom || 'Origine'}
                          </span>
                          <span className="text-slate-400">➔</span>
                          <span className="truncate font-medium text-slate-800">
                            {t.entrepotDestination?.nom || 'Cible'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs mt-1 pt-2 border-t border-slate-100/80">
                          <span className="text-slate-500">
                            Expédié: <strong>{expedie}</strong> · Reçu: <strong>{recue}</strong>
                          </span>
                          <span
                            className={`font-bold ${
                              ecart === 0
                                ? 'text-emerald-700'
                                : ecart < 0
                                ? 'text-rose-700'
                                : 'text-amber-700'
                            }`}
                          >
                            Écart: {ecart > 0 ? `+${ecart}` : ecart}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* ── Colonne de droite : Fiche détaillée de rapprochement (8 colonnes) ── */}
          <div className="lg:col-span-8 space-y-6">
            {chargementDetail ? (
              <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-slate-400 shadow-xs">
                <RefreshCw size={24} className="animate-spin mx-auto mb-3 text-blue-500" />
                Chargement des détails du transfert...
              </div>
            ) : !transfertDetail ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-16 text-center text-slate-400 shadow-xs">
                <ArrowLeftRight size={36} className="mx-auto mb-3 text-slate-300" />
                <h3 className="text-sm font-bold text-slate-700">Aucun dossier sélectionné</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Sélectionnez un transfert dans la liste de gauche pour procéder au rapprochement.
                </p>
              </div>
            ) : (
              <>
                {/* ── Barre d'action supérieure Superadmin ── */}
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900">
                        Transfert #{transfertDetail.id.slice(-8).toUpperCase()}
                      </h2>
                      {getBadgeStatut(transfertDetail.statut)}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Rapprochement des données déclarées lors du départ et de l’arrivée.
                    </p>
                  </div>

                  {/* Boutons d'action conditionnels */}
                  <div className="flex items-center gap-2.5">
                    {transfertDetail.statut === 'reception_brouillon' && (
                      <>
                        {/* Bouton Valider : activé uniquement si écart = 0 */}
                        <button
                          type="button"
                          onClick={() => setModalValidationOuverte(true)}
                          disabled={ecartActuel !== 0 || actionEnCours}
                          title={
                            ecartActuel !== 0
                              ? `Validation impossible : écart de ${ecartActuel} unité(s) constaté`
                              : 'Valider définitivement ce transfert conforme'
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition shadow-xs ${
                            ecartActuel === 0
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer'
                              : 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200'
                          }`}
                        >
                          <Check size={14} />
                          Valider le transfert
                        </button>

                        {/* Bouton Déclarer anomalie : mis en évidence si écart != 0 */}
                        <button
                          type="button"
                          onClick={() => setModalAnomalieOuverte(true)}
                          disabled={actionEnCours}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition shadow-xs ${
                            ecartActuel !== 0
                              ? 'bg-rose-600 text-white hover:bg-rose-700 cursor-pointer'
                              : 'bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer'
                          }`}
                        >
                          <AlertTriangle size={14} />
                          Déclarer une anomalie d’écart
                        </button>
                      </>
                    )}

                    {transfertDetail.statut === 'valide' && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
                        <CheckCircle size={14} className="text-emerald-600" />
                        Transfert validé et stock synchronisé
                      </span>
                    )}

                    {transfertDetail.statut === 'anomalie' && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-800 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-lg">
                        <AlertOctagon size={14} className="text-rose-600" />
                        Dossier consigné en anomalie
                      </span>
                    )}
                  </div>
                </div>

                {/* ── Table comparative expédition / réception ── */}
                <TransferComparisonTable transfert={transfertDetail} />

                {/* ── Preuves photographiques comparatives ── */}
                <TransferEvidenceCompare transfert={transfertDetail} />

                {/* ── Notes et commentaires de résolution existants ── */}
                {(transfertDetail.commentaire_resolution || transfertDetail.motif_anomalie) && (
                  <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Historique de clôture du dossier
                    </h4>
                    {transfertDetail.motif_anomalie && (
                      <div className="rounded-lg bg-rose-50 border border-rose-100 p-3 text-xs">
                        <span className="font-bold text-rose-900 block mb-1">
                          Motif de l'anomalie déclaré :
                        </span>
                        <p className="text-rose-800">{transfertDetail.motif_anomalie}</p>
                      </div>
                    )}
                    {transfertDetail.commentaire_resolution && (
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs">
                        <span className="font-bold text-slate-900 block mb-1">
                          Commentaire du Superadmin :
                        </span>
                        <p className="text-slate-700">{transfertDetail.commentaire_resolution}</p>
                      </div>
                    )}
                    {transfertDetail.valide_par && (
                      <p className="text-[11px] text-slate-500">
                        Décision consignée par : <strong>{transfertDetail.valide_par}</strong>
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── Modale de validation définitive ── */}
      {modalValidationOuverte && (
        <Modal
          onClose={() => setModalValidationOuverte(false)}
          title="Validation définitive du transfert"
        >
          <div className="p-6 space-y-4">
            <div className="flex items-center gap-3 rounded-lg bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900">
              <CheckCircle size={20} className="text-emerald-600 shrink-0" />
              <div>
                <p className="font-bold">Contrôle de conformité validé</p>
                <p className="text-emerald-800 mt-0.5">
                  La quantité reçue ({transfertDetail?.quantite_recue}) correspond exactement à la quantité expédiée ({transfertDetail?.quantite_expediee}). L'écart constaté est nul (0).
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Cette action va clore l'opération de transfert. Les unités en transit seront décrémentées et le stock définitif de l'entrepôt destinataire sera mis à jour en état <strong>« EN_STOCK »</strong>.
            </p>

            <div>
              <label
                htmlFor="commentaire-validation"
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                Commentaire ou référence d’approbation (optionnel)
              </label>
              <textarea
                id="commentaire-validation"
                rows={3}
                value={commentaireValidation}
                onChange={(e) => setCommentaireValidation(e.target.value)}
                placeholder="Ex: Vérification effectuée, palettes complètes et étiquettes conformes..."
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalValidationOuverte(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={executerValidation}
                disabled={actionEnCours}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {actionEnCours ? 'Validation en cours...' : 'Confirmer la validation'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── Modale de déclaration d'anomalie ── */}
      {modalAnomalieOuverte && (
        <Modal
          onClose={() => setModalAnomalieOuverte(false)}
          title="Déclaration d'anomalie d'écart"
        >
          <div className="p-6 space-y-4">
            <div className="flex items-center gap-3 rounded-lg bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-900">
              <AlertTriangle size={20} className="text-rose-600 shrink-0" />
              <div>
                <p className="font-bold">Déclaration d'écart critique</p>
                <p className="text-rose-800 mt-0.5">
                  Écart constaté : <strong>{ecartActuel > 0 ? `+${ecartActuel}` : ecartActuel} unité(s)</strong> (Expédié: {transfertDetail?.quantite_expediee}, Reçu: {transfertDetail?.quantite_recue}).
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="motif-anomalie"
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                Motif de l’anomalie <span className="text-rose-500">*</span>
              </label>
              <input
                id="motif-anomalie"
                type="text"
                required
                value={motifAnomalie}
                onChange={(e) => setMotifAnomalie(e.target.value)}
                placeholder="Ex: Manquant de 2 colis à l'ouverture du conteneur"
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs text-slate-900 focus:border-rose-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="commentaire-anomalie"
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                Précisions et consignes d'investigation
              </label>
              <textarea
                id="commentaire-anomalie"
                rows={3}
                value={commentaireAnomalie}
                onChange={(e) => setCommentaireAnomalie(e.target.value)}
                placeholder="Indiquez les actions entreprises (enquête transporteur, vérification stock départ, etc.)"
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs text-slate-900 focus:border-rose-600 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalAnomalieOuverte(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={executerDeclarationAnomalie}
                disabled={actionEnCours || !motifAnomalie.trim()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {actionEnCours ? 'Enregistrement...' : 'Déclarer l’anomalie'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </WorkspaceLayout>
  );
}
