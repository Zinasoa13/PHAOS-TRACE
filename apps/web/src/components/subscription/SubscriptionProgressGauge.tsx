import React from 'react';

export interface SubscriptionProgressGaugeProps {
  /** Pourcentage restant sur la période de 30 jours (0 à 100). */
  percentage: number;
  /** Masque ou affiche l'étiquette numérique à droite de la barre. */
  showLabel?: boolean;
  /** Hauteur personnalisée ou taille compacte. */
  size?: 'sm' | 'md';
}

export const SubscriptionProgressGauge: React.FC<
  SubscriptionProgressGaugeProps
> = ({ percentage, showLabel = true, size = 'md' }) => {
  const clamped = Number.isFinite(percentage)
    ? Math.max(0, Math.min(100, Math.round(percentage * 100) / 100))
    : 0;

  // Règle métier Tâche 1.5 : vert > 50%, orange 20-50%, rouge < 20%
  const isGreen = clamped > 50;
  const isOrange = clamped >= 20 && clamped <= 50;

  const barColorClass = isGreen
    ? 'bg-emerald-500 dark:bg-emerald-400'
    : isOrange
      ? 'bg-amber-500 dark:bg-amber-400'
      : 'bg-red-600 dark:bg-red-500';

  const textColorClass = isGreen
    ? 'text-emerald-700 dark:text-emerald-300'
    : isOrange
      ? 'text-amber-700 dark:text-amber-300'
      : 'text-red-700 dark:text-red-400';

  const trackHeightClass = size === 'sm' ? 'h-2' : 'h-2.5';

  return (
    <div className="flex min-w-[140px] items-center gap-2.5">
      <div
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Pourcentage d'abonnement restant : ${clamped}%`}
        className={`w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800 ${trackHeightClass}`}
      >
        <div
          className={`${trackHeightClass} rounded-full transition-all duration-300 ${barColorClass}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      {showLabel && (
        <span
          className={`w-12 shrink-0 text-right text-xs font-semibold tabular-nums ${textColorClass}`}
        >
          {clamped}%
        </span>
      )}
    </div>
  );
};

export default SubscriptionProgressGauge;