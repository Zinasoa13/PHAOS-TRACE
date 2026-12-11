import WorkspaceLayout from '../../components/layout/WorkspaceLayout';
import UnifiedReportPanel from '../../components/reports/UnifiedReportPanel';

export default function EntrepriseCartographiePage() {
  return (
    <WorkspaceLayout basePath="/company" active="carte" tag="· PHAOS TRACE — Cartographie Entreprise">
      <header className="page-heading">
        <div>
          <h1>Cartographie Entreprise</h1>
          <p className="sub">Filtrez par région les ménages servis, les ventes et les revendeurs géolocalisés.</p>
        </div>
      </header>
      <UnifiedReportPanel initialType="ENTREPRISE" showMaps />
    </WorkspaceLayout>
  );
}
