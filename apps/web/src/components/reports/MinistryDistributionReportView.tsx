import type { ReactNode } from 'react';
import type {
  UnifiedReportData,
  UnifiedReportRegion,
} from '../../services/reports.service';
import {
  KpiCards,
  RegionalBarChart,
  RegionTable,
  ReportLineChart,
} from './UnifiedReportCharts';
import type { ReportBarSerie, ReportSerie } from './unifiedReportConfig';

const KPIS_DISTRIBUTIONS = [
  'distributions_effectuees',
  'recettes_declarees_subventionnees',
  'menages_total_distribution',
  'menages_statut_distribution_validee',
  'ecart_distribution_quota',
  'quota_foyers',
  'taux_atteinte_quota',
];

const SERIES_PROGRESSION: Record<string, ReportSerie> = {
  distributions_cumulees: {
    label: 'Distributions cumulées (gratuit + subventionné)',
    color: '#2563eb',
  },
  cible_quota: { label: 'Trajectoire cible du quota', color: '#ea580c' },
};

const SERIES_RYTHME: Record<string, ReportSerie> = {
  distributions_effectuees: {
    label: 'Distributions enregistrées (gratuit + subventionné)',
    color: '#16a34a',
  },
};

const SERIES_BARRES: ReportBarSerie[] = [
  { key: 'quota_foyers', label: 'Quota projet', color: '#2563eb' },
  {
    key: 'distributions_effectuees',
    label: 'Distributions effectuées',
    color: '#16a34a',
  },
  {
    key: 'ecart_distribution_quota',
    label: 'Écart au quota',
    color: '#ea580c',
  },
];

export default function MinistryDistributionReportView({
  rapport,
  regions,
  regionSelectionnee,
  onSelectRegion,
  children,
}: {
  rapport: UnifiedReportData;
  regions: UnifiedReportRegion[];
  regionSelectionnee: string;
  onSelectRegion: (region: string) => void;
  children?: ReactNode;
}) {
  return (
    <>
      <KpiCards kpis={rapport.kpis} cles={KPIS_DISTRIBUTIONS} />

      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))',
          gap: 16,
        }}
      >
        <ReportLineChart
          titre="Progression cumulée et trajectoire du quota"
          points={rapport.linecharts.progression_quota ?? []}
          series={SERIES_PROGRESSION}
        />
        <ReportLineChart
          titre="Rythme périodique des distributions"
          points={rapport.linecharts.rythme_distributions ?? []}
          series={SERIES_RYTHME}
        />
      </section>

      <RegionalBarChart
        titre="Comparaison régionale des distributions"
        data={regions}
        series={SERIES_BARRES}
        regionSelectionnee={regionSelectionnee}
        onSelectRegion={onSelectRegion}
      />

      {children}

      <RegionTable regions={regions} />
    </>
  );
}
