import { useState } from 'react';
import WorkspaceLayout from '../../components/layout/WorkspaceLayout';
import UnifiedReportPanel from '../../components/reports/UnifiedReportPanel';
import type { TypeRapport } from '../../services/reports.service';
import { useAuthStore } from '../../store/auth.store';

export default function UnifiedReportsPage() {
  const role = useAuthStore((state) => state.role);
  const normalise = (role ?? '').toUpperCase();
  const estSuperAdmin = normalise === 'SUPER_ADMIN' || normalise === 'SUPERADMIN';
  const estEntreprise =
    normalise === 'COMPANY_MANAGER' || normalise === 'RESPONSABLE_ENTREPRISE';
  const estMinistere =
    normalise === 'MINISTRY' ||
    normalise === 'MINISTERE' ||
    normalise === 'DONOR' ||
    normalise === 'BAILLEUR';
  const basePath = estMinistere
    ? '/institution'
    : estEntreprise
      ? '/company'
      : '/admin';

  const typeParDefaut: TypeRapport = estEntreprise ? 'ENTREPRISE' : 'MINISTERE';
  const [typeSouhaite, setTypeSouhaite] =
    useState<TypeRapport>(typeParDefaut);

  const options: Array<{
    valeur: TypeRapport;
    libelle: string;
    autorise: boolean;
  }> = [
    {
      valeur: 'ENTREPRISE',
      libelle: 'Entreprise',
      autorise: estSuperAdmin || estEntreprise,
    },
    {
      valeur: 'MINISTERE',
      libelle: 'Ministère',
      autorise: estSuperAdmin || estMinistere,
    },
  ];
  const typeRapport =
    options.find((option) => option.valeur === typeSouhaite)?.autorise
      ? typeSouhaite
      : typeParDefaut;

  return (
    <WorkspaceLayout
      basePath={basePath}
      active="rapports"
      tag="· PHAOS TRACE — Rapport unifié"
    >
      <header className="page-heading">
        <div>
          <h1>Rapport unifié</h1>
          <p className="sub">
            Basculez entre la vue Ventes (Entreprise) et la vue Distributions
            (Ministère). Les filtres région et période actualisent les KPI, les
            graphiques et l’export.
          </p>
        </div>
      </header>

      <div
        className="row"
        role="group"
        aria-label="Vue du rapport"
        style={{ gap: 8, marginBottom: 16 }}
      >
        {options.map((option) => (
          <button
            key={option.valeur}
            type="button"
            className={typeRapport === option.valeur ? 'btn primary' : 'btn'}
            aria-pressed={typeRapport === option.valeur}
            disabled={!option.autorise}
            title={
              option.autorise
                ? undefined
                : 'Cette vue n’est pas autorisée pour votre rôle.'
            }
            onClick={() => setTypeSouhaite(option.valeur)}
          >
            {option.libelle}
          </button>
        ))}
      </div>

      <UnifiedReportPanel key={typeRapport} typeRapport={typeRapport} />
    </WorkspaceLayout>
  );
}
