import WorkspaceLayout from '../../components/layout/WorkspaceLayout';
import UnifiedReportPanel from '../../components/reports/UnifiedReportPanel';
import { useAuthStore } from '../../store/auth.store';

export default function UnifiedReportsPage() {
  const role = useAuthStore((state) => state.role);
  const normalise = (role ?? '').toUpperCase();
  const basePath = normalise === 'MINISTRY' || normalise === 'DONOR' ||
    normalise === 'MINISTERE' || normalise === 'BAILLEUR'
    ? '/institution'
    : normalise === 'COMPANY_MANAGER' || normalise === 'RESPONSABLE_ENTREPRISE'
      ? '/company'
      : '/admin';
  const allowSwitch = normalise === 'SUPER_ADMIN' || normalise === 'SUPERADMIN';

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
            Analyse des ventes ou des distributions selon votre rôle et les filtres sélectionnés.
          </p>
        </div>
      </header>
      <UnifiedReportPanel allowSwitch={allowSwitch} />
    </WorkspaceLayout>
  );
}
