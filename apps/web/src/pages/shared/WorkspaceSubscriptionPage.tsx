import { useCallback, useEffect, useState } from 'react';
import WorkspaceLayout from '../../components/layout/WorkspaceLayout';
import { subscriptionsService, type MySubscriptionStatus } from '../../services/subscriptions.service';
import { useAuthStore } from '../../store/auth.store';

function date(value: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(parsed);
}

export default function WorkspaceSubscriptionPage() {
  const role = useAuthStore((state) => state.role)?.toUpperCase();
  const basePath = role === 'MINISTERE' ? '/institution' : '/company';
  const [status, setStatus] = useState<MySubscriptionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setStatus(await subscriptionsService.getMonAbonnement());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible de charger votre abonnement.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <WorkspaceLayout basePath={basePath} tag="· PHAOS TRACE — Mon abonnement">
      <header className="page-heading">
        <div><h1>Abonnement & Suivi</h1><p className="sub">Consultez votre plan et son utilisation.</p></div>
        <button type="button" className="btn" disabled={loading} onClick={() => void load()}>{loading ? 'Actualisation…' : 'Actualiser'}</button>
      </header>
      {error && <div role="alert" className="section-error">{error}</div>}
      {loading && !status && <p role="status">Chargement de l’abonnement…</p>}
      {status && (
        <section className="card" style={{ maxWidth: 720, padding: 20 }}>
          <h2 style={{ marginTop: 0 }}>Plan {status.est_soumis_abonnement ? 'mensuel' : 'PHAOS TRACE'}</h2>
          <p><strong>Statut :</strong> {status.est_actif ? 'Actif' : status.est_soumis_abonnement ? 'Inactif / expiré' : 'Sans abonnement requis'}</p>
          <p><strong>Début :</strong> {date(status.date_debut)}</p>
          <p><strong>Validité jusqu’au :</strong> {date(status.date_expiration)}</p>
          <p><strong>Jours restants :</strong> {status.jours_restants}</p>
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-sm"><span>Utilisation restante</span><strong>{Math.max(0, Math.min(100, status.pourcentage_restant))}%</strong></div>
            <div className="h-3 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.max(0, Math.min(100, status.pourcentage_restant))}%` }} />
            </div>
          </div>
        </section>
      )}
    </WorkspaceLayout>
  );
}
