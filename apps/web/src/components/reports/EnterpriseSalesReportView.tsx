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

const KPIS_VENTES = [
  'ventes_effectuees',
  'distributions_effectuees',
  'chiffre_affaires_encaisse',
  'menages_total_vente',
  'menages_statut_vente_validee',
  'revendeurs_enregistres',
  'sav_retours',
  'sav_rebuts',
];

const SERIES_VENTES_PAR_CANAL: Record<string, ReportSerie> = {
  vente_revendeur: { label: 'Vente à revendeur', color: '#2563eb' },
  vente_menage_agent: { label: 'Vente ménage par agent', color: '#16a34a' },
  vente_client_final: {
    label: 'Revendeur → client simple (non enregistré)',
    color: '#ea580c',
  },
};

const SERIES_ECOULEMENT: Record<string, ReportSerie> = {
  unites_cedees_revendeurs: {
    label: 'Unités cédées aux revendeurs',
    color: '#2563eb',
  },
  unites_vendues_clients: {
    label: 'Unités vendues aux clients / ménages',
    color: '#ea580c',
  },
};

const SERIES_BARRES: ReportBarSerie[] = [
  { key: 'ventes_effectuees', label: 'Ventes effectuées', color: '#2563eb' },
  {
    key: 'menages_statut_vente_validee',
    label: 'Ménages validés',
    color: '#16a34a',
  },
];

export default function EnterpriseSalesReportView({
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
      <KpiCards kpis={rapport.kpis} cles={KPIS_VENTES} />

      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))',
          gap: 16,
        }}
      >
        <ReportLineChart
          titre="Évolution des ventes par canal"
          points={rapport.linecharts.ventes_par_canal ?? []}
          series={SERIES_VENTES_PAR_CANAL}
        />
        <ReportLineChart
          titre="Écoulement des ventes revendeurs"
          points={rapport.linecharts.ecoulement_revendeurs ?? []}
          series={SERIES_ECOULEMENT}
        />
      </section>

      <RegionalBarChart
        titre="Comparaison régionale des ventes"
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
