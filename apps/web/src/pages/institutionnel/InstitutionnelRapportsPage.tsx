import WorkspaceLayout from '../../components/layout/WorkspaceLayout';
import UnifiedReportPanel from '../../components/reports/UnifiedReportPanel';

export default function InstitutionnelRapportsPage() {
  return (
    <WorkspaceLayout basePath="/institution" active="rapports" tag="· PHAOS TRACE — Rapport Ministère">
      <header className="page-heading">
        <div>
          <h1>Rapport Ministère</h1>
          <p className="sub">Suivi des projets, quotas, distributions effectuées et taux d’avancement.</p>
        </div>
      </header>
      <UnifiedReportPanel initialType="MINISTERE" />
    </WorkspaceLayout>
  );
}
