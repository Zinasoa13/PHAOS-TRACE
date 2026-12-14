import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, RefreshCw, Sparkles, UserCheck, X } from 'lucide-react';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import {
  subscriptionsService,
  type SubscriptionAdminItem,
} from '../services/subscriptions.service';

type ContactFields = { telephone?: string | null; phone?: string | null };

function getNomClient(item: SubscriptionAdminItem): string {
  const u = item.utilisateur;
  if (!u) return item.utilisateur_id;
  const full = `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim();
  return full || u.username || item.utilisateur_id;
}

function getContact(item: SubscriptionAdminItem): string {
  const u = item.utilisateur as (SubscriptionAdminItem['utilisateur'] & ContactFields) | null;
  return u?.telephone || u?.phone || '—';
}

/** Événement déclencheur : l'abonnement du client est tombé à 0 %. */
const estATrenteZero = (a: SubscriptionAdminItem) => (a.pourcentage_restant ?? 0) <= 0;

export const ActivationPage: React.FC = () => {
  const [abonnements, setAbonnements] = useState<SubscriptionAdminItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const charger = useCallback(async (silencieux = false) => {
    if (!silencieux) setLoading(true);
    setErrorMessage(null);
    try {
      setAbonnements(await subscriptionsService.getAbonnements());
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Impossible de charger la liste des clients.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void charger();
    // Surveillance : un client dont l'abonnement atteint 0 % apparaît automatiquement.
    const timer = window.setInterval(() => void charger(true), 30000);
    return () => window.clearInterval(timer);
  }, [charger]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const aActiver = useMemo(() => abonnements.filter(estATrenteZero), [abonnements]);

  const activer = async (abo: SubscriptionAdminItem) => {
    setActivatingId(abo.id);
    setErrorMessage(null);
    try {
      await subscriptionsService.reactiverAbonnement(abo.id); // remet l'abonnement à 100 %
      setToastMessage(`Compte de ${getNomClient(abo)} activé : abonnement réinitialisé à 100%.`);
      await charger(true);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "L'activation a échoué.");
    } finally {
      setActivatingId(null);
    }
  };

  return (
    <WorkspaceLayout active="dashboard" tag="· Section ACTIVATION">
      <div className="min-h-screen space-y-6 bg-slate-50 p-6 text-slate-900">
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed right-6 top-6 z-50 flex max-w-md items-start gap-3 rounded-xl border border-emerald-300 bg-emerald-600 px-4 py-3 text-sm font-medium text-white shadow-xl"
          >
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            <span className="flex-1">{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label="Fermer la notification"
              className="rounded p-0.5 text-emerald-100 hover:bg-emerald-700 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-orange-600 p-2.5 text-white shadow-xs">
              <UserCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">ACTIVATION — Comptes clients</h1>
              <p className="text-sm text-slate-600">
                Clients (Responsable entreprise, Ministère) dont l'abonnement est à 0%.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void charger()}
            disabled={loading || activatingId !== null}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Actualisation...' : 'Actualiser'}
          </button>
        </header>

        {errorMessage && (
          <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
            {errorMessage}
          </div>
        )}

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wider text-slate-600">
                  <th className="px-4 py-3 font-semibold">Nom du client</th>
                  <th className="px-4 py-3 font-semibold">Mail</th>
                  <th className="px-4 py-3 font-semibold">Contact</th>
                  <th className="px-4 py-3 font-semibold">Abonnement</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {aActiver.map((abo) => (
                  <tr key={abo.id} className="transition hover:bg-slate-50/70">
                    <td className="px-4 py-3.5 font-semibold text-slate-900">{getNomClient(abo)}</td>
                    <td className="px-4 py-3.5 text-slate-700">{abo.utilisateur?.email ?? '—'}</td>
                    <td className="px-4 py-3.5 text-slate-700">{getContact(abo)}</td>
                    <td className="px-4 py-3.5">
                      <span className="inline-block rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                        0%
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => void activer(abo)}
                        disabled={activatingId !== null}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {activatingId === abo.id ? 'Activation...' : 'ACTIVER'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {aActiver.length === 0 && (
            <div className="p-8 text-center text-sm text-slate-500">
              {loading ? 'Chargement...' : 'Aucun client en attente d\'activation.'}
            </div>
          )}
        </section>
      </div>
    </WorkspaceLayout>
  );
};

export default ActivationPage;
