import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import {
  obtenirRapportUnifie,
  telechargerRapportUnifie,
  type ExportRapportFormat,
  type TypeRapport,
  type UnifiedReportData,
  type UnifiedReportFilters,
  type UnifiedReportMapPoint,
  type UnifiedReportPoint,
} from '../../services/reports.service';
import { useAuthStore } from '../../store/auth.store';

interface UnifiedReportPanelProps {
  initialType?: TypeRapport;
  allowSwitch?: boolean;
  showMaps?: boolean;
}

const LABELS_KPI: Record<string, string> = {
  ventes_effectuees: 'Ventes effectuées',
  chiffre_affaires_encaisse: 'Chiffre d’affaires encaissé',
  menages_total_vente: 'Ménages (vente)',
  menages_statut_vente_validee: 'Ménages avec vente validée',
  revendeurs_enregistres: 'Revendeurs enregistrés',
  distributions_effectuees: 'Distributions effectuées',
  recettes_declarees_subventionnees: 'Recettes déclarées (subventionné)',
  menages_total_distribution: 'Ménages (distribution)',
  menages_statut_distribution_validee: 'Ménages avec distribution validée',
  ecart_distribution_quota: 'Écart au quota',
  taux_atteinte_quota: 'Taux d’atteinte du quota (%)',
  quota_foyers: 'Quota de foyers',
};

const SERIES_VENTES: Record<string, { label: string; color: string }> = {
  vente_revendeur: { label: 'Vente à revendeur', color: '#2563eb' },
  vente_menage_agent: { label: 'Vente ménage par agent', color: '#16a34a' },
  vente_client_final: { label: 'Revendeur → client final', color: '#ea580c' },
  unites_cedees_revendeurs: { label: 'Unités cédées aux revendeurs', color: '#2563eb' },
  unites_vendues_clients: { label: 'Unités vendues aux clients', color: '#ea580c' },
};

const SERIES_MINISTERE: Record<string, { label: string; color: string }> = {
  distributions_cumulees: { label: 'Distributions cumulées', color: '#2563eb' },
  cible_quota: { label: 'Trajectoire cible du quota', color: '#ea580c' },
  distributions_effectuees: { label: 'Distributions enregistrées', color: '#16a34a' },
};

function roleType(role: string | null): TypeRapport {
  const normalise = (role ?? '').toUpperCase();
  return normalise === 'COMPANY_MANAGER' || normalise === 'RESPONSABLE_ENTREPRISE'
    ? 'ENTREPRISE'
    : 'MINISTERE';
}

function GraphiqueLineaire({
  titre,
  points,
  series,
}: {
  titre: string;
  points: UnifiedReportPoint[];
  series: Record<string, { label: string; color: string }>;
}) {
  return (
    <section className="card" style={{ padding: 16, minWidth: 0 }}>
      <h2 style={{ marginTop: 0, fontSize: 16 }}>{titre}</h2>
      <div style={{ height: 280 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 12, bottom: 8, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="date" />
            <YAxis />
            <Tooltip />
            <Legend />
            {Object.entries(series).map(([key, config]) => (
              <Line
                key={key}
                type="monotone"
                dataKey={key}
                name={config.label}
                stroke={config.color}
                strokeWidth={2}
                dot={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function CarteRapport({
  rapport,
  regionSelectionnee,
}: {
  rapport: UnifiedReportData;
  regionSelectionnee: string;
}) {
  const points: Array<{ kind: string; point: UnifiedReportMapPoint; color: string }> = [];
  for (const point of rapport.cartographie.operations) {
    points.push({ kind: rapport.type_rapport === 'ENTREPRISE' ? 'Point de vente' : 'Distribution', point, color: '#2563eb' });
  }
  for (const point of rapport.cartographie.menages_valides) {
    points.push({ kind: 'Ménage validé', point, color: '#16a34a' });
  }
  for (const point of rapport.cartographie.revendeurs) {
    points.push({ kind: 'Revendeur', point, color: '#ea580c' });
  }
  const filtered = regionSelectionnee
    ? points.filter(({ point }) => point.region?.toLocaleLowerCase('fr-FR') === regionSelectionnee.toLocaleLowerCase('fr-FR'))
    : points;

  return (
    <section className="card" style={{ padding: 16 }}>
      <h2 style={{ marginTop: 0, fontSize: 16 }}>Cartographie des opérations et ménages validés</h2>
      {filtered.length === 0 ? (
        <p className="cell-secondary">Aucune position géographique disponible pour les filtres sélectionnés.</p>
      ) : (
        <MapContainer center={[-19.5, 46.8]} zoom={5} style={{ height: 380, borderRadius: 10 }}>
          <TileLayer
            attribution="© OpenStreetMap contributors"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {filtered.map(({ kind, point, color }) => (
            <CircleMarker
              key={`${kind}-${point.id}`}
              center={[point.latitude, point.longitude]}
              radius={7}
              pathOptions={{ color, fillColor: color, fillOpacity: 0.8 }}
            >
              <Popup>
                <strong>{kind}</strong>
                <br />
                {point.nom ?? point.type ?? point.canal ?? point.id}
                <br />
                {point.region ?? 'Région non renseignée'}
              </Popup>
            </CircleMarker>
          ))}
        </MapContainer>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 10, fontSize: 12 }}>
        <span><b style={{ color: '#2563eb' }}>●</b> {rapport.type_rapport === 'ENTREPRISE' ? 'Points de vente' : 'Distributions'}</span>
        <span><b style={{ color: '#16a34a' }}>●</b> Ménages validés</span>
        {rapport.type_rapport === 'ENTREPRISE' && <span><b style={{ color: '#ea580c' }}>●</b> Revendeurs</span>}
      </div>
    </section>
  );
}

export default function UnifiedReportPanel({
  initialType,
  allowSwitch = false,
  showMaps = false,
}: UnifiedReportPanelProps) {
  const role = useAuthStore((state) => state.role);
  const [typeRapport, setTypeRapport] = useState<TypeRapport>(initialType ?? roleType(role));
  const [region, setRegion] = useState('');
  const [dateDebut, setDateDebut] = useState('');
  const [dateFin, setDateFin] = useState('');
  const [projetId, setProjetId] = useState('');
  const [entrepriseId, setEntrepriseId] = useState('');
  const [rapport, setRapport] = useState<UnifiedReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<ExportRapportFormat | null>(null);
  const [error, setError] = useState('');
  const requestId = useRef(0);
  const filtre: UnifiedReportFilters = useMemo(() => ({
    type_rapport: typeRapport,
    region: region || undefined,
    date_debut: dateDebut || undefined,
    date_fin: dateFin || undefined,
    projet_id: projetId || undefined,
    entreprise_id: typeRapport === 'ENTREPRISE' ? entrepriseId || undefined : undefined,
  }), [typeRapport, region, dateDebut, dateFin, projetId, entrepriseId]);

  useEffect(() => {
    const currentRequestId = ++requestId.current;
    void Promise.resolve()
      .then(() => {
        if (currentRequestId === requestId.current) {
          setLoading(true);
          setError('');
        }
        return obtenirRapportUnifie(filtre);
      })
      .then((data) => {
        if (currentRequestId === requestId.current) setRapport(data);
      })
      .catch((cause: unknown) => {
        if (currentRequestId === requestId.current) {
          setError(cause instanceof Error ? cause.message : 'Impossible de charger le rapport.');
        }
      })
      .finally(() => {
        if (currentRequestId === requestId.current) setLoading(false);
      });
    return () => {
      if (currentRequestId === requestId.current) requestId.current += 1;
    };
  }, [filtre]);

  const exporter = async (format: ExportRapportFormat) => {
    setExporting(format);
    setError('');
    try {
      await telechargerRapportUnifie(filtre, format);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Impossible d’exporter le rapport.');
    } finally {
      setExporting(null);
    }
  };

  const onBarClick = (entry: unknown) => {
    if (entry && typeof entry === 'object' && 'region' in entry && typeof entry.region === 'string') {
      setRegion(entry.region);
    }
  };

  const series1: Record<string, { label: string; color: string }> = typeRapport === 'ENTREPRISE'
    ? { vente_revendeur: SERIES_VENTES.vente_revendeur, vente_menage_agent: SERIES_VENTES.vente_menage_agent, vente_client_final: SERIES_VENTES.vente_client_final }
    : { distributions_cumulees: SERIES_MINISTERE.distributions_cumulees, cible_quota: SERIES_MINISTERE.cible_quota };
  const series2: Record<string, { label: string; color: string }> = typeRapport === 'ENTREPRISE'
    ? { unites_cedees_revendeurs: SERIES_VENTES.unites_cedees_revendeurs, unites_vendues_clients: SERIES_VENTES.unites_vendues_clients }
    : { distributions_effectuees: SERIES_MINISTERE.distributions_effectuees };
  const chart1 = typeRapport === 'ENTREPRISE' ? 'ventes_par_canal' : 'progression_quota';
  const chart2 = typeRapport === 'ENTREPRISE' ? 'ecoulement_revendeurs' : 'rythme_distributions';
  const keyBar1 = typeRapport === 'ENTREPRISE' ? 'ventes_effectuees' : 'quota_foyers';
  const keyBar2 = typeRapport === 'ENTREPRISE' ? 'menages_statut_vente_validee' : 'distributions_effectuees';
  const bar1Label = typeRapport === 'ENTREPRISE' ? 'Ventes' : 'Quota projet';
  const bar2Label = typeRapport === 'ENTREPRISE' ? 'Ménages validés' : 'Distributions';
  const currencyKeys = new Set(['chiffre_affaires_encaisse', 'recettes_declarees_subventionnees']);

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {allowSwitch && (
        <div className="row" role="group" aria-label="Vue du rapport" style={{ gap: 8 }}>
          {(['ENTREPRISE', 'MINISTERE'] as TypeRapport[]).map((type) => (
            <button
              key={type}
              type="button"
              className={typeRapport === type ? 'btn primary' : 'btn'}
              aria-pressed={typeRapport === type}
              onClick={() => {
                setTypeRapport(type);
                setRegion('');
              }}
            >
              {type === 'ENTREPRISE' ? 'Entreprise' : 'Ministère'}
            </button>
          ))}
        </div>
      )}

      <section className="card" style={{ padding: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, alignItems: 'end' }}>
          <label className="field" style={{ margin: 0 }}>
            Région
            <select value={region} onChange={(event) => setRegion(event.target.value)}>
              <option value="">Toutes les régions</option>
              {(rapport?.regions ?? []).map((entry) => (
                <option key={entry.region} value={entry.region}>{entry.region}</option>
              ))}
            </select>
          </label>
          <label className="field" style={{ margin: 0 }}>
            Date de début
            <input type="date" value={dateDebut} onChange={(event) => setDateDebut(event.target.value)} />
          </label>
          <label className="field" style={{ margin: 0 }}>
            Date de fin
            <input type="date" value={dateFin} onChange={(event) => setDateFin(event.target.value)} />
          </label>
          <label className="field" style={{ margin: 0 }}>
            Projet (UUID)
            <input value={projetId} onChange={(event) => setProjetId(event.target.value)} placeholder="Tous les projets" />
          </label>
          {allowSwitch && typeRapport === 'ENTREPRISE' && (
            <label className="field" style={{ margin: 0 }}>
              Entreprise (UUID)
              <input value={entrepriseId} onChange={(event) => setEntrepriseId(event.target.value)} placeholder="Toutes les entreprises" />
            </label>
          )}
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {(['csv', 'xlsx', 'pdf'] as ExportRapportFormat[]).map((format) => (
              <button key={format} type="button" className="btn" disabled={!rapport || Boolean(exporting)} onClick={() => void exporter(format)}>
                {exporting === format ? 'Export…' : format.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </section>

      {error && <div role="alert" className="section-error">{error}</div>}
      {loading && <p role="status">Chargement du rapport…</p>}
      {rapport && (
        <>
          <section aria-label="Indicateurs clés" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12 }}>
            {Object.entries(rapport.kpis).map(([key, value]) => (
              <div className="card" key={key} style={{ padding: 14 }}>
                <small className="cell-secondary">{LABELS_KPI[key] ?? key}</small>
                <div style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                  {currencyKeys.has(key)
                    ? `${Number(value).toLocaleString('fr-FR')} Ar`
                    : Number(value).toLocaleString('fr-FR')}
                </div>
              </div>
            ))}
          </section>

          <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: 16 }}>
            <GraphiqueLineaire
              titre={typeRapport === 'ENTREPRISE' ? 'Évolution des ventes par canal' : 'Progression cumulée et trajectoire du quota'}
              points={rapport.linecharts[chart1] ?? []}
              series={series1}
            />
            <GraphiqueLineaire
              titre={typeRapport === 'ENTREPRISE' ? 'Écoulement des ventes revendeurs' : 'Rythme périodique des distributions'}
              points={rapport.linecharts[chart2] ?? []}
              series={series2}
            />
          </section>

          <section className="card" style={{ padding: 16 }}>
            <h2 style={{ marginTop: 0, fontSize: 16 }}>Comparaison régionale — cliquer sur une barre pour filtrer</h2>
            <div style={{ height: 320 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rapport.regions} onClick={(event) => onBarClick((event as { activePayload?: Array<{ payload?: unknown }> } | null)?.activePayload?.[0]?.payload)} margin={{ top: 8, right: 12, bottom: 45, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="region" angle={-25} textAnchor="end" interval={0} height={60} />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey={keyBar1} name={bar1Label} fill="#2563eb" onClick={(entry) => onBarClick(entry)} />
                  <Bar dataKey={keyBar2} name={bar2Label} fill="#16a34a" onClick={(entry) => onBarClick(entry)} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {showMaps && <CarteRapport rapport={rapport} regionSelectionnee={region} />}
          {rapport.regions.length > 0 && (
            <section className="card table-card" aria-label="Données détaillées par région">
              <div className="section-heading"><h2>Détail régional</h2></div>
              <div className="table-scroll">
                <table>
                  <thead><tr>{Object.keys(rapport.regions[0]).map((key) => <th key={key}>{LABELS_KPI[key] ?? (key === 'region' ? 'Région' : key)}</th>)}</tr></thead>
                  <tbody>
                    {rapport.regions.map((entry) => (
                      <tr key={entry.region}>
                        {Object.entries(entry).map(([key, value]) => (
                          <td key={key}>{typeof value === 'number' ? value.toLocaleString('fr-FR') : value}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
