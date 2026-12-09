import { useEffect, useMemo, useRef, useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import {
  obtenirRapportUnifie,
  telechargerRapportUnifie,
  type ExportRapportFormat,
  type TypeRapport,
  type UnifiedReportData,
  type UnifiedReportFilters,
  type UnifiedReportMapPoint,
  type UnifiedReportRegion,
} from '../../services/reports.service';
import { useAuthStore } from '../../store/auth.store';
import EnterpriseSalesReportView from './EnterpriseSalesReportView';
import MinistryDistributionReportView from './MinistryDistributionReportView';

interface UnifiedReportPanelProps {
  /** Type de rapport contrôlé par le parent (page Rapport). */
  typeRapport?: TypeRapport;
  /** Type initial pour les dashboards qui ne pilotent pas le filtre. */
  initialType?: TypeRapport;
  showMaps?: boolean;
}

function roleType(role: string | null): TypeRapport {
  const normalise = (role ?? '').toUpperCase();
  return normalise === 'COMPANY_MANAGER' || normalise === 'RESPONSABLE_ENTREPRISE'
    ? 'ENTREPRISE'
    : normalise === 'MINISTRY' || normalise === 'MINISTERE' ||
        normalise === 'DONOR' || normalise === 'BAILLEUR'
      ? 'MINISTERE'
      : 'ENTREPRISE';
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
    points.push({
      kind: rapport.type_rapport === 'ENTREPRISE' ? 'Point de vente' : 'Distribution',
      point,
      color: '#2563eb',
    });
  }
  for (const point of rapport.cartographie.menages_valides) {
    points.push({ kind: 'Ménage validé', point, color: '#16a34a' });
  }
  for (const point of rapport.cartographie.revendeurs) {
    points.push({ kind: 'Revendeur', point, color: '#ea580c' });
  }
  const filtered = regionSelectionnee
    ? points.filter(
        ({ point }) =>
          point.region?.toLocaleLowerCase('fr-FR') ===
          regionSelectionnee.toLocaleLowerCase('fr-FR'),
      )
    : points;

  return (
    <section className="card" style={{ padding: 16 }}>
      <h2 style={{ marginTop: 0, fontSize: 16 }}>
        Cartographie des opérations et ménages validés
      </h2>
      {filtered.length === 0 ? (
        <p className="cell-secondary">
          Aucune position géographique disponible pour les filtres sélectionnés.
        </p>
      ) : (
        <MapContainer
          center={[-19.5, 46.8]}
          zoom={5}
          style={{ height: 380, borderRadius: 10 }}
        >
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
          <b style={{ color: '#2563eb' }}>●</b>{' '}
          {rapport.type_rapport === 'ENTREPRISE' ? 'Points de vente' : 'Distributions'}
        </span>
        <span>
          <b style={{ color: '#16a34a' }}>●</b> Ménages validés
        </span>
        {rapport.type_rapport === 'ENTREPRISE' && (
          <span>
            <b style={{ color: '#ea580c' }}>●</b> Revendeurs
          </span>
        )}
      </div>
    </section>
  );
}

export default function UnifiedReportPanel({
  typeRapport: typeRapportControle,
  initialType,
  showMaps = false,
}: UnifiedReportPanelProps) {
  const role = useAuthStore((state) => state.role);
  const [typeInterne] = useState<TypeRapport>(initialType ?? roleType(role));
  const typeRapport = typeRapportControle ?? typeInterne;
  const estSuperAdmin = ['SUPER_ADMIN', 'SUPERADMIN'].includes(
    (role ?? '').toUpperCase(),
  );

  const [region, setRegion] = useState('');
  const [dateDebut, setDateDebut] = useState('');
  const [dateFin, setDateFin] = useState('');
  const [projetId, setProjetId] = useState('');
  const [entrepriseId, setEntrepriseId] = useState('');
  const [rapport, setRapport] = useState<UnifiedReportData | null>(null);
  const [regionsReference, setRegionsReference] = useState<UnifiedReportRegion[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<ExportRapportFormat | null>(null);
  const [error, setError] = useState('');
  const requestId = useRef(0);
  const regionsRequestId = useRef(0);

  const filtreBase: UnifiedReportFilters = useMemo(
    () => ({
      type_rapport: typeRapport,
      date_debut: dateDebut || undefined,
      date_fin: dateFin || undefined,
      projet_id: projetId || undefined,
      entreprise_id:
        typeRapport === 'ENTREPRISE' ? entrepriseId || undefined : undefined,
    }),
    [typeRapport, dateDebut, dateFin, projetId, entrepriseId],
  );

  const filtre: UnifiedReportFilters = useMemo(
    () => ({ ...filtreBase, region: region || undefined }),
    [filtreBase, region],
  );

  useEffect(() => {
    const currentRequestId = ++requestId.current;
    let annule = false;

    const charger = async () => {
      if (annule || currentRequestId !== requestId.current) return;
      setLoading(true);
      setError('');

      try {
        const data = await obtenirRapportUnifie(filtre);
        if (annule || currentRequestId !== requestId.current) return;
        setRapport(data);
        // Sans région, la réponse porte déjà l'intégralité des régions.
        if (!region) setRegionsReference(data.regions);
      } catch (cause: unknown) {
        if (annule || currentRequestId !== requestId.current) return;
        setError(
          cause instanceof Error
            ? cause.message
            : 'Impossible de charger le rapport.',
        );
      } finally {
        if (!annule && currentRequestId === requestId.current) {
          setLoading(false);
        }
      }
    };

    void Promise.resolve().then(charger);

    return () => {
      annule = true;
      if (currentRequestId === requestId.current) requestId.current += 1;
    };
  }, [filtre, region]);

  // Référentiel régional non filtré : le BarChart et la liste des régions
  // restent complets même lorsqu'une région est sélectionnée.
  useEffect(() => {
    const currentRequestId = ++regionsRequestId.current;
    let annule = false;

    const charger = async () => {
      try {
        const data = await obtenirRapportUnifie(filtreBase);
        if (!annule && currentRequestId === regionsRequestId.current) {
          setRegionsReference(data.regions);
        }
      } catch {
        // Le rapport principal affiche déjà l'erreur éventuelle.
      }
    };

    void Promise.resolve().then(charger);

    return () => {
      annule = true;
    };
  }, [filtreBase]);

  const exporter = async (format: ExportRapportFormat) => {
    setExporting(format);
    setError('');
    try {
      await telechargerRapportUnifie(filtre, format);
    } catch (cause: unknown) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Impossible d’exporter le rapport.',
      );
    } finally {
      setExporting(null);
    }
  };

  const regionsOptions = useMemo(() => {
    const noms = new Set(regionsReference.map((entree) => entree.region));
    if (region) noms.add(region);
    return Array.from(noms).sort((a, b) => a.localeCompare(b, 'fr-FR'));
  }, [regionsReference, region]);

  const filtreActif = Boolean(
    region || dateDebut || dateFin || projetId || entrepriseId,
  );

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <section className="card" style={{ padding: 14 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 12,
            alignItems: 'end',
          }}
        >
          <label className="field" style={{ margin: 0 }}>
            Région
            <select
              value={region}
              onChange={(event) => setRegion(event.target.value)}
            >
              <option value="">Toutes les régions</option>
              {regionsOptions.map((nom) => (
                <option key={nom} value={nom}>
                  {nom}
                </option>
              ))}
            </select>
          </label>
          <label className="field" style={{ margin: 0 }}>
            Date de début
            <input
              type="date"
              value={dateDebut}
              onChange={(event) => setDateDebut(event.target.value)}
            />
          </label>
          <label className="field" style={{ margin: 0 }}>
            Date de fin
            <input
              type="date"
              value={dateFin}
              onChange={(event) => setDateFin(event.target.value)}
            />
          </label>
          <label className="field" style={{ margin: 0 }}>
            Projet (UUID)
            <input
              value={projetId}
              onChange={(event) => setProjetId(event.target.value)}
              placeholder="Tous les projets"
            />
          </label>
          {estSuperAdmin && typeRapport === 'ENTREPRISE' && (
            <label className="field" style={{ margin: 0 }}>
              Entreprise (UUID)
              <input
                value={entrepriseId}
                onChange={(event) => setEntrepriseId(event.target.value)}
                placeholder="Toutes les entreprises"
              />
            </label>
          )}
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {(['csv', 'xlsx', 'pdf'] as ExportRapportFormat[]).map((format) => (
              <button
                key={format}
                type="button"
                className="btn"
                disabled={!rapport || Boolean(exporting)}
                onClick={() => void exporter(format)}
              >
                {exporting === format ? 'Export…' : format.toUpperCase()}
              </button>
            ))}
            {filtreActif && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setRegion('');
                  setDateDebut('');
                  setDateFin('');
                  setProjetId('');
                  setEntrepriseId('');
                }}
              >
                Réinitialiser
              </button>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div role="alert" className="section-error">
          {error}
        </div>
      )}
      {loading && !rapport && <p role="status">Chargement du rapport…</p>}
      {loading && rapport && <p role="status">Mise à jour du rapport…</p>}

      {rapport && (
        <>
          {typeRapport === 'ENTREPRISE' ? (
            <EnterpriseSalesReportView
              rapport={rapport}
              regions={regionsReference}
              regionSelectionnee={region}
              onSelectRegion={(valeur) =>
                setRegion((precedente) =>
                  precedente === valeur ? '' : valeur,
                )
              }
            />
          ) : (
            <MinistryDistributionReportView
              rapport={rapport}
              regions={regionsReference}
              regionSelectionnee={region}
              onSelectRegion={(valeur) =>
                setRegion((precedente) =>
                  precedente === valeur ? '' : valeur,
                )
              }
            />
          )}

          {showMaps && (
            <CarteRapport rapport={rapport} regionSelectionnee={region} />
          )}
        </>
      )}
    </div>
  );
}
