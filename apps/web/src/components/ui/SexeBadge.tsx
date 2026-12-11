import { normaliserSexe } from '../../utils/normaliserSexe';

interface SexeBadgeProps {
  valeur?: string | null;
}

/**
 * Badge accessible affichant le symbole universel du sexe (♀ / ♂).
 * Le libellé complet est exposé via `title` et `aria-label`.
 */
export default function SexeBadge({ valeur }: SexeBadgeProps) {
  const { code, symbole, libelle } = normaliserSexe(valeur);

  const palette =
    code === 'FEMME'
      ? {
          background: '#fce7f3',
          border: '1px solid #f9a8d4',
          color: '#be185d',
        }
      : code === 'HOMME'
        ? {
            background: '#dbeafe',
            border: '1px solid #93c5fd',
            color: '#1d4ed8',
          }
        : {
            background: '#f1f5f9',
            border: '1px solid #cbd5e1',
            color: '#64748b',
          };

  return (
    <span
      role="img"
      aria-label={libelle}
      title={libelle}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 28,
        height: 28,
        borderRadius: '50%',
        fontWeight: 700,
        fontSize: 17,
        lineHeight: 1,
        ...palette,
      }}
    >
      {symbole}
    </span>
  );
}
