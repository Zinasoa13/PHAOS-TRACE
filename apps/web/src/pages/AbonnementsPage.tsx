import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import {
  abonnementsService,
  type AbonnementItem,
  type StatutAbonnement,
} from '../services/abonnements.service';

const ROLE_LABELS: Record<string, string> = {
  COMPANY_MANAGER: 'Responsable entreprise',
  RESPONSABLE_ENTREPRISE: 'Responsable entreprise',
  DONOR: 'Bailleur',
  BAILLEUR: 'Bailleur',
  MINISTRY: 'Ministère',
  MINISTERE: 'Ministère',
};

function formaterDate(dateIso?: string | null): string {
  if (!dateIso) return '—';
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return dateIso;
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d);
}

function couleurPourcentage(pourcentage: number, statut: StatutAbonnement): string {
  if (statut !== 'actif' || pourcentage < 20) return 'bg-red-500';
  if (pourcentage <= 50) return 'bg-amber-500';
  return 'bg-emerald-500';
}

function badgeStatut(statut: StatutAbonnement) {
  switch (statut) {
    case 'actif':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Actif
        </span>
      );
    case 'expire':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
          <XCircle className="w-3.5 h-3.5" />
          Expiré
        </span>
      );
    case 'suspendu':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
          <ShieldAlert className="w-3.5 h-3.5" />
          Suspendu
        </span>
      );
  }
}

export const AbonnementsPage: React.FC = () => {
  const [abonnements, setAbonnements] = useState<AbonnementItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [reactivatingId, setReactivatingId] = useState<string | null>(null);
  const [statutFiltre, setStatutFiltre] = useState<StatutAbonnement | 'tous'>('tous');
  const [recherche, setRecherche] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const chargerAbonnements = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const liste = await abonnementsService.getAbonnements();
      setAbonnements(liste);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Impossible de charger la liste des abonnements clients.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void chargerAbonnements();
  }, [chargerAbonnements]);

  const handleReactiver = async (abonnement: AbonnementItem) => {
    setReactivatingId(abonnement.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const misAJour = await abonnementsService.reactiverAbonnement(abonnement.id);
      setAbonnements((prev) =>
        prev.map((item) => (item.id === misAJour.id ? misAJour : item)),
      );
      const nomClient = misAJour.utilisateur
        ? `${misAJour.utilisateur.firstName} ${misAJour.utilisateur.lastName}`.trim() ||
          misAJour.utilisateur.username
        : misAJour.utilisateur_id;
      setSuccessMessage(
        `Abonnement de ${nomClient} activé avec succès jusqu'au ${formaterDate(misAJour.date_expiration)} (100% — 30 jours).`,
      );
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Erreur lors de la réactivation de l'abonnement.",
      );
    } finally {
      setReactivatingId(null);
    }
  };

  const abonnementsFiltres = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return abonnements.filter((item) => {
      if (statutFiltre !== 'tous' && item.statut !== statutFiltre) {
        return false;
      }
      if (!q) return true;

      const u = item.utilisateur;
      const champs = [
        u?.firstName,
        u?.lastName,
        u?.username,
        u?.email,
        u?.role,
        u?.organization?.name,
        u?.dolibarrTiersId,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return champs.includes(q);
    });
  }, [abonnements, statutFiltre, recherche]);

  const stats = useMemo(() => {
    const total = abonnements.length;
    const actifs = abonnements.filter((a) => a.statut === 'actif').length;
    const expires = abonnements.filter((a) => a.statut === 'expire').length;
    const moyennePct =
      total > 0
        ? Math.round(
            (abonnements.reduce((acc, a) => acc + (a.pourcentage_restant ?? 0), 0) /
              total) *
              10,
          ) / 10
        : 0;
    return { total, actifs, expires, moyennePct };
  }, [abonnements]);

  return (
    <WorkspaceLayout active="dashboard" tag="· Abonnements clients (1 mois)">
      <div className="p-6 space-y-6 bg-slate-50 min-h-screen text-slate-900">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-orange-600 text-white shadow-xs">
              <CreditCard className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">
                ABONNEMENT — Supervision des accès clients
              </h1>
              <p className="text-sm text-slate-600">
                Suivi du cycle mensuel (30 jours) pour les comptes Responsable entreprise, Bailleur et Ministère.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void chargerAbonnements()}
            disabled={loading || reactivatingId !== null}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Actualisation...' : 'Actualiser'}
          </button>
        </header>

        {/* Cartes de synthèse */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total abonnements
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{stats.total}</div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-2xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Comptes actifs
            </div>
            <div className="mt-1 text-2xl font-bold text-emerald-800">{stats.actifs}</div>
          </div>
          <div className="rounded-xl border border-red-200 bg-red-50/50 p-4 shadow-2xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-red-700">
              Comptes expirés / bloqués
            </div>
            <div className="mt-1 text-2xl font-bold text-red-800">{stats.expires}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Moyenne validité restante
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{stats.moyennePct}%</div>
          </div>
        </section>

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

        {/* Barre de filtrage et recherche */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'tous', label: 'Tous' },
                  { id: 'actif', label: 'Actifs' },
                  { id: 'expire', label: 'Expirés' },
                  { id: 'suspendu', label: 'Suspendus' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatutFiltre(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    statutFiltre === tab.id
                      ? 'bg-orange-600 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
                placeholder="Rechercher client, email, organisation..."
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm focus:border-orange-500 focus:outline-none"
              />
            </div>
          </div>

          {loading && abonnements.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Chargement des abonnements clients...
            </div>
          ) : abonnementsFiltres.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Aucun abonnement ne correspond aux critères sélectionnés.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wider text-slate-600">
                    <th className="py-3 px-4 font-semibold">Client</th>
                    <th className="py-3 px-4 font-semibold">Rôle & Organisation</th>
                    <th className="py-3 px-4 font-semibold">Cycle (Début → Échéance)</th>
                    <th className="py-3 px-4 font-semibold w-56">% Restant (1 mois)</th>
                    <th className="py-3 px-4 font-semibold">Statut</th>
                    <th className="py-3 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {abonnementsFiltres.map((abo) => {
                    const user = abo.utilisateur;
                    const nomComplet = user
                      ? `${user.firstName} ${user.lastName}`.trim() || user.username
                      : abo.utilisateur_id;
                    const roleLibelle = user?.role
                      ? ROLE_LABELS[user.role.toUpperCase()] ?? user.role
                      : '—';
                    const pct = Math.max(0, Math.min(100, abo.pourcentage_restant ?? 0));
                    const enCours = reactivatingId === abo.id;

                    return (
                      <tr key={abo.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{nomComplet}</div>
                          <div className="text-xs text-slate-500">
                            {user ? `@${user.username} · ${user.email}` : abo.utilisateur_id}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800 border border-slate-200">
                            {roleLibelle}
                          </span>
                          <div className="text-xs text-slate-600 mt-1">
                            {user?.organization?.name ?? 'Sans organisation'}
                            {user?.dolibarrTiersId ? ` · Tiers #${user.dolibarrTiersId}` : ''}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-xs text-slate-600">
                          <div>Début : {formaterDate(abo.date_debut)}</div>
                          <div className="mt-0.5 font-medium text-slate-800">
                            Fin : {formaterDate(abo.date_expiration)}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-bold text-slate-800">{pct.toFixed(1)}%</span>
                            <span className="inline-flex items-center gap-1 text-slate-500">
                              <Clock className="w-3 h-3" />
                              {abo.statut === 'actif' ? `${abo.jours_restants} j restant(s)` : '0 j'}
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${couleurPourcentage(
                                pct,
                                abo.statut,
                              )}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </td>

                        <td className="py-3.5 px-4">{badgeStatut(abo.statut)}</td>

                        <td className="py-3.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => void handleReactiver(abo)}
                            disabled={enCours}
                            title="Réactiver pour une nouvelle période de 30 jours (J+30)"
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition disabled:opacity-50 ${
                              abo.statut === 'actif'
                                ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                                : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-2xs'
                            }`}
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            {enCours
                              ? 'Activation...'
                              : abo.statut === 'actif'
                                ? 'Renouveler (J+30)'
                                : 'Activer'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </WorkspaceLayout>
  );
};

export default AbonnementsPage;
