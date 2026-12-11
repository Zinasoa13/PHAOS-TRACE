import WorkspaceLayout from '../../components/layout/WorkspaceLayout';
import UnifiedReportPanel from '../../components/reports/UnifiedReportPanel';

export default function InstitutionnelCartographiePage() {
  return (
    <WorkspaceLayout basePath="/institution" active="carte" tag="· PHAOS TRACE — Cartographie Ministère">
      <header className="page-heading">
        <div>
          <h1>Cartographie Institutionnelle</h1>
          <p className="sub">Ménages et distributions par région, avec distinction des statuts de distribution.</p>
        </div>
      </header>
      <UnifiedReportPanel initialType="MINISTERE" showMaps />
    </WorkspaceLayout>
  );
}
