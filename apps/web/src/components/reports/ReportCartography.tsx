import { useMemo } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import type {
  TypeRapport,
  UnifiedReportData,
  UnifiedReportMapPoint,
  UnifiedReportRegion,
} from '../../services/reports.service';

interface ReportCartographyProps {
  typeRapport: TypeRapport;
  rapport: UnifiedReportData;
  regions: UnifiedReportRegion[];
  pointsDeVente?: UnifiedReportMapPoint[];
  regionSelectionnee: string;
  onSelectRegion: (region: string) => void;
}

type TypeCouche = 'operations' | 'menages' | 'revendeurs';

interface PointCarte {
  type: TypeCouche;
  point: UnifiedReportMapPoint;
}

interface StatsRegion {
  region: string;
  operations: number;
  menages: number;
  revendeurs: number;
}

const COULEURS: Record<TypeCouche, string> = {
  operations: '#2563eb',
  menages: '#16a34a',
  revendeurs: '#ea580c',
};

function cleRegion(region: string | null | undefined): string {
  const valeur = region?.trim();
  return valeur || 'Non renseignée';
}

function memeRegion(
  gauche: string | null | undefined,
  droite: string,
): boolean {
  return (
    cleRegion(gauche).localeCompare(cleRegion(droite), 'fr', {
      sensitivity: 'accent',
    }) === 0
  );
}

export default function ReportCartography({
  typeRapport,
  rapport,
  regions,
  pointsDeVente = [],
  regionSelectionnee,
  onSelectRegion,
}: ReportCartographyProps) {
  const estEntreprise = typeRapport === 'ENTREPRISE';

  // Les points de vente proviennent des entrepôts/sites de l'organisation.
  // À défaut, on retombe sur les positions de vente géolocalisées du rapport.
  const sourceOperations =
    estEntreprise && pointsDeVente.length > 0
      ? pointsDeVente
      : rapport.cartographie.operations;
  const labelOperations = estEntreprise
    ? pointsDeVente.length > 0
      ? 'Point de vente'
      : 'Point de vente (vente géolocalisée)'
    : 'Distribution';

  const points: PointCarte[] = useMemo(
    () => [
      ...sourceOperations.map((point) => ({
        type: 'operations' as const,
        point,
      })),
      ...rapport.cartographie.menages_valides.map((point) => ({
        type: 'menages' as const,
        point,
      })),
      ...rapport.cartographie.revendeurs.map((point) => ({
        type: 'revendeurs' as const,
        point,
      })),
    ],
    [sourceOperations, rapport.cartographie],
  );

  const statsParRegion = useMemo(() => {
    const stats = new Map<string, StatsRegion>();
    const obtenir = (region: string | null | undefined) => {
      const cle = cleRegion(region);
      const existante = stats.get(cle);
      if (existante) return existante;
      const nouvelle: StatsRegion = {
        region: cle,
        operations: 0,
        menages: 0,
        revendeurs: 0,
      };
      stats.set(cle, nouvelle);
      return nouvelle;
    };

    for (const region of regions) obtenir(region.region);
    for (const point of sourceOperations) obtenir(point.region).operations += 1;
    for (const point of rapport.cartographie.menages_valides) {
      obtenir(point.region).menages += 1;
    }
    for (const point of rapport.cartographie.revendeurs) {
      obtenir(point.region).revendeurs += 1;
    }

    return Array.from(stats.values()).sort(
      (a, b) =>
        b.menages - a.menages ||
        b.operations - a.operations ||
        a.region.localeCompare(b.region, 'fr'),
    );
  }, [regions, sourceOperations, rapport.cartographie]);

  const pointsAffiches = regionSelectionnee
    ? points.filter(({ point }) => memeRegion(point.region, regionSelectionnee))
    : points;

  const compteur = (type: TypeCouche) =>
    pointsAffiches.filter((point) => point.type === type).length;

  return (
    <section className="card" style={{ padding: 16 }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          justifyContent: 'space-between',
          alignItems: 'flex-start',
        }}
      >
        <div>
          <h2 style={{ marginTop: 0, marginBottom: 4, fontSize: 16 }}>
            {estEntreprise
              ? 'Cartographie des ventes, ménages validés et revendeurs'
              : 'Cartographie des distributions et ménages validés'}
          </h2>
          <p className="cell-secondary" style={{ margin: 0 }}>
            {estEntreprise
              ? 'Points de vente, ménages avec statut_vente = VALIDEE et revendeurs enregistrés.'
              : 'Distributions gratuites et subventionnées, et ménages avec statut_distribution = VALIDEE.'}
          </p>
        </div>
        <label className="field" style={{ margin: 0, minWidth: 220 }}>
          Filtrer la carte par région
          <select
            value={regionSelectionnee}
            onChange={(event) => onSelectRegion(event.target.value)}
          >
            <option value="">Toutes les régions</option>
            {statsParRegion.map((stat) => (
              <option key={stat.region} value={stat.region}>
                {stat.region}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div style={{ marginTop: 14 }}>
        <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>
          {estEntreprise
            ? 'Ménages validés par région (statut_vente = VALIDEE)'
            : 'Ménages validés par région (statut_distribution = VALIDEE)'}
        </h3>
        {statsParRegion.length === 0 ? (
          <p className="cell-secondary">Aucune région géolocalisée disponible.</p>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {statsParRegion.map((stat) => {
              const actif =
                Boolean(regionSelectionnee) &&
                memeRegion(stat.region, regionSelectionnee);
              return (
                <button
                  key={stat.region}
                  type="button"
                  className={actif ? 'btn primary' : 'btn'}
                  aria-pressed={actif}
                  onClick={() => onSelectRegion(stat.region)}
                  style={{
                    display: 'grid',
                    gap: 2,
                    textAlign: 'left',
                    padding: '8px 10px',
                  }}
                >
                  <strong style={{ fontSize: 12 }}>{stat.region}</strong>
                  <span style={{ fontSize: 11 }}>
                    {stat.menages.toLocaleString('fr-FR')} ménage(s) validé(s)
                  </span>
                  <span style={{ fontSize: 11 }}>
                    {stat.operations.toLocaleString('fr-FR')}{' '}
                    {estEntreprise ? 'point(s) de vente' : 'distribution(s)'}
                  </span>
                  {estEntreprise && (
                    <span style={{ fontSize: 11 }}>
                      {stat.revendeurs.toLocaleString('fr-FR')} revendeur(s)
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ marginTop: 14 }}>
        {pointsAffiches.length === 0 ? (
          <p className="cell-secondary">
            Aucune position géographique disponible pour les filtres sélectionnés.
          </p>
        ) : (
          <MapContainer
            center={[-19.5, 46.8]}
            zoom={5}
            style={{ height: 400, borderRadius: 10 }}
          >
            <TileLayer
              attribution="© OpenStreetMap contributors"
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {pointsAffiches.map(({ type, point }) => {
              const label =
                type === 'operations'
                  ? labelOperations
                  : type === 'menages'
                    ? 'Ménage validé'
                    : 'Revendeur';
              return (
                <CircleMarker
                  key={`${type}-${point.id}`}
                  center={[point.latitude, point.longitude]}
                  radius={type === 'operations' ? 8 : 7}
                  pathOptions={{
                    color: COULEURS[type],
                    fillColor: COULEURS[type],
                    fillOpacity: 0.8,
                  }}
                >
                  <Popup>
                    <strong>{label}</strong>
                    <br />
                    {point.nom ?? point.type ?? point.canal ?? point.id}
                    <br />
                    {cleRegion(point.region)}
                  </Popup>
                </CircleMarker>
              );
            })}
          </MapContainer>
        )}
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 14,
          marginTop: 10,
          fontSize: 12,
        }}
      >
        <span>
          <b style={{ color: COULEURS.operations }}>●</b>{' '}
          {estEntreprise ? 'Points de vente' : 'Distributions'} (
          {compteur('operations').toLocaleString('fr-FR')})
        </span>
        <span>
          <b style={{ color: COULEURS.menages }}>●</b> Ménages validés (
          {compteur('menages').toLocaleString('fr-FR')})
        </span>
        {estEntreprise && (
          <span>
            <b style={{ color: COULEURS.revendeurs }}>●</b> Revendeurs enregistrés
            ({compteur('revendeurs').toLocaleString('fr-FR')})
          </span>
        )}
      </div>
    </section>
  );
}
