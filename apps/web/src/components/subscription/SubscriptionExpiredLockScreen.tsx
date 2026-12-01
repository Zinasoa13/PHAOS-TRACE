import React from 'react';

export interface SubscriptionExpiredLockScreenProps {
  /** Indique si l'écran de verrouillage doit être affiché. */
  isOpen: boolean;
  /** Message explicite renvoyé par l'API (ex: code SUBSCRIPTION_EXPIRED). */
  message?: string;
  /** Date d'expiration éventuelle formatée ou brute. */
  dateExpiration?: string;
  /** Pourcentage restant éventuel (généralement 0). */
  pourcentageRestant?: number;
  /** Action optionnelle pour fermer/réessayer si le parent gère l'état. */
  onRetry?: () => void;
  /** Action optionnelle pour déconnecter la session courante. */
  onLogout?: () => void;
}

export const SubscriptionExpiredLockScreen: React.FC<
  SubscriptionExpiredLockScreenProps
> = ({
  isOpen,
  message = "Votre abonnement de 30 jours est expiré ou inactif. L'accès aux fonctionnalités métier est temporairement verrouillé.",
  dateExpiration,
  pourcentageRestant,
  onRetry,
  onLogout,
}) => {
  if (!isOpen) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="subscription-expired-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:p-8">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-400">
            <svg
              className="h-6 w-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
              />
            </svg>
          </div>
          <div>
            <span className="inline-flex items-center rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-red-700 ring-1 ring-inset ring-red-600/20 dark:bg-red-950/60 dark:text-red-300 dark:ring-red-500/30">
              SUBSCRIPTION_EXPIRED
            </span>
            <h2
              id="subscription-expired-title"
              className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100"
            >
              Abonnement expiré ou inactif
            </h2>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {message}
        </p>

        {(dateExpiration || typeof pourcentageRestant === 'number') && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                État du cycle (30 jours) :{' '}
                <strong className="font-semibold text-red-600 dark:text-red-400">
                  Inactif / Expiré
                </strong>
              </span>
              {typeof pourcentageRestant === 'number' && (
                <span>
                  Restant : <strong>{Math.max(0, Math.min(100, pourcentageRestant))}%</strong>
                </span>
              )}
            </div>
            {dateExpiration && (
              <p className="mt-1.5 text-slate-500 dark:text-slate-400">
                Date d'expiration : <strong>{dateExpiration}</strong>
              </p>
            )}
          </div>
        )}

        <div className="mt-5 rounded-xl bg-amber-50/90 p-3.5 text-xs leading-relaxed text-amber-900 ring-1 ring-inset ring-amber-600/20 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-500/30">
          Veuillez contacter le <strong>Superadmin</strong> afin de réactiver
          votre abonnement pour une nouvelle période de 30 jours et rétablir
          l'accès à vos tableaux de bord, à la cartographie et aux opérations.
        </div>

        {(onRetry || onLogout) && (
          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Se déconnecter
              </button>
            )}
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
              >
                Vérifier à nouveau
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default SubscriptionExpiredLockScreen;