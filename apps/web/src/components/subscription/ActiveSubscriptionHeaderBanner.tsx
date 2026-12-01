import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Lock } from 'lucide-react';
import { useAuthStore } from '../../store/auth.store';
import {
  subscriptionsService,
  type MySubscriptionStatus,
} from '../../services/subscriptions.service';

const CLIENT_SUBSCRIPTION_ROLES = new Set([
  'COMPANY_MANAGER',
  'RESPONSABLE_ENTREPRISE',
  'DONOR',
  'BAILLEUR',
  'MINISTRY',
  'MINISTERE',
]);

function formatShortDate(dateIso?: string | null): string {
  if (!dateIso) return '—';
  const parsed = new Date(dateIso);
  if (Number.isNaN(parsed.getTime())) return dateIso;
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(parsed);
}

/**
 * Tâche 1.6 — Bannière d'information affichée dans l'en-tête client.
 * Indique l'état actif de l'abonnement (cycle de 30 jours, % restant / échéance)
 * et bascule immédiatement en alerte de verrouillage dès l'expiration.
 */
export const ActiveSubscriptionHeaderBanner: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.role);
  const subscriptionExpired = useAuthStore((s) => s.subscriptionExpired);
  const subscriptionExpiredInfo = useAuthStore((s) => s.subscriptionExpiredInfo);
  const setSubscriptionExpired = useAuthStore((s) => s.setSubscriptionExpired);

  const [status, setStatus] = useState<MySubscriptionStatus | null>(null);

  const upperRole = (role || '').toUpperCase();
  const isClientRole = CLIENT_SUBSCRIPTION_ROLES.has(upperRole);

  useEffect(() => {
    if (!isAuthenticated || !isClientRole) {
      setStatus(null);
      return;
    }

    let active = true;
    subscriptionsService
      .getMonAbonnement()
      .then((data) => {
        if (!active) return;
        setStatus(data);
        if (data.est_soumis_abonnement && !data.est_actif) {
          setSubscriptionExpired({
            message:
              "Votre abonnement d'un mois est expiré ou inactif. Veuillez contacter le Superadmin.",
            dateExpiration: data.date_expiration ?? undefined,
            pourcentageRestant: data.pourcentage_restant,
          });
        }
      })
      .catch(() => {
        // Les erreurs réseau ponctuelles n'écrasent pas l'état existant
      });

    return () => {
      active = false;
    };
  }, [isAuthenticated, isClientRole, setSubscriptionExpired]);

  if (!isAuthenticated || !isClientRole) {
    return null;
  }

  const isLocked =
    subscriptionExpired || (status !== null && status.est_soumis_abonnement && !status.est_actif);

  if (isLocked) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-2 border-b border-red-300 bg-red-50 px-4 py-2 text-xs text-red-900"
      >
        <div className="flex items-center gap-2 font-semibold">
          <Lock className="h-3.5 w-3.5 text-red-600" />
          <span>
            Abonnement expiré / bloqué —{' '}
            {subscriptionExpiredInfo?.message ??
              'Contactez le Superadmin pour réactiver votre cycle de 30 jours.'}
          </span>
        </div>
        <span className="rounded-full bg-red-100 px-2 py-0.5 font-bold text-red-800">
          SUBSCRIPTION_EXPIRED
        </span>
      </div>
    );
  }

  if (!status) {
    return null;
  }

  const pct = Math.max(0, Math.min(100, Math.round(status.pourcentage_restant * 10) / 10));

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200 bg-emerald-50/80 px-4 py-2 text-xs text-emerald-950"
    >
      <div className="flex items-center gap-2 font-medium">
        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
        <span>
          <strong>Abonnement Actif</strong> · Cycle mensuel (30 jours)
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 font-semibold text-emerald-800 ring-1 ring-emerald-200">
          <Clock className="h-3 w-3" />
          {pct}% restant ({status.jours_restants} j)
        </span>
        {status.date_expiration && (
          <span className="text-emerald-800">
            Échéance : <strong>{formatShortDate(status.date_expiration)}</strong>
          </span>
        )}
      </div>
    </div>
  );
};

export default ActiveSubscriptionHeaderBanner;
