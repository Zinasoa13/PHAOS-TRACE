import WorkspaceLayout from '../../components/layout/WorkspaceLayout';
import UnifiedReportPanel from '../../components/reports/UnifiedReportPanel';

export default function MinistryDashboardPage() {
  return (
    <WorkspaceLayout
      basePath="/institution"
      active="dashboard"
      tag="· PHAOS TRACE — Vision Ministère / Bailleur"
    >
      <header className="page-heading">
        <div>
          <h1>Tableau de bord Ministère / Bailleur</h1>
          <p className="sub">
            Vue agrégée des distributions gratuites et subventionnées, quotas, ménages validés et positions disponibles.
          </p>
        </div>
      </header>
      <UnifiedReportPanel initialType="MINISTERE" showMaps />
    </WorkspaceLayout>
  );
}
