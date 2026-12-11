import { useEffect, useMemo, useRef, useState } from 'react';
import {
  listerPointsDeVente,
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
import ReportCartography from './ReportCartography';

interface UnifiedReportPanelProps {
  /** Type de rapport contrôlé par le parent (page Rapport). */
  typeRapport?: TypeRapport;
  /** Type initial pour les dashboards qui ne pilotent pas le filtre. */
  initialType?: TypeRapport;
  showMaps?: boolean;
}

function roleType(role: string | null): TypeRapport {
  const normalise = (role ?? '').toUpperCase();
  return normalise === 'RESPONSABLE_ENTREPRISE'
    ? 'ENTREPRISE'
    : normalise === 'MINISTERE'
      ? 'MINISTERE'
      : 'ENTREPRISE';
}

export default function UnifiedReportPanel({
  typeRapport: typeRapportControle,
  initialType,
  showMaps = false,
}: UnifiedReportPanelProps) {
  const role = useAuthStore((state) => state.role);
  const [typeInterne] = useState<TypeRapport>(initialType ?? roleType(role));
  const typeRapport = typeRapportControle ?? typeInterne;
  const estSuperAdmin = ['SUPERADMIN'].includes(
    (role ?? '').toUpperCase(),
  );

  const [region, setRegion] = useState('');
  const [dateDebut, setDateDebut] = useState('');
  const [dateFin, setDateFin] = useState('');
  const [projetId, setProjetId] = useState('');
  const [entrepriseId, setEntrepriseId] = useState('');
  const [rapport, setRapport] = useState<UnifiedReportData | null>(null);
  const [rapportReference, setRapportReference] =
    useState<UnifiedReportData | null>(null);
  const [regionsReference, setRegionsReference] = useState<UnifiedReportRegion[]>([]);
  const [pointsDeVente, setPointsDeVente] = useState<UnifiedReportMapPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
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
  }, [filtre, region, refreshKey]);

  useEffect(() => {
    const refresh = () => setRefreshKey((current) => current + 1);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 30_000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  // Référentiel régional non filtré : le BarChart et la liste des régions
  // restent complets même lorsqu'une région est sélectionnée.
  useEffect(() => {
    const currentRequestId = ++regionsRequestId.current;
    let annule = false;

    const charger = async () => {
      try {
        const data = await obtenirRapportUnifie(filtreBase);
        if (!annule && currentRequestId === regionsRequestId.current) {
          setRapportReference(data);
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
  }, [filtreBase, refreshKey]);

  // Points de vente (entrepôts/sites) pour la cartographie du dashboard Entreprise.
  useEffect(() => {
    if (!showMaps || typeRapport !== 'ENTREPRISE') return;

    let actif = true;
    void listerPointsDeVente()
      .then((points) => {
        if (actif) setPointsDeVente(points);
      })
      .catch(() => {
        // La carte reste utilisable avec les positions de vente du rapport.
        if (actif) setPointsDeVente([]);
      });

    return () => {
      actif = false;
    };
  }, [showMaps, typeRapport]);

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

  const basculerRegion = (valeur: string) => {
    setRegion((precedente) => (precedente === valeur ? '' : valeur));
  };

  const cartographie =
    showMaps && rapport ? (
      <ReportCartography
        typeRapport={typeRapport}
        rapport={rapportReference ?? rapport}
        regions={regionsReference}
        pointsDeVente={pointsDeVente}
        regionSelectionnee={region}
        onSelectRegion={basculerRegion}
      />
    ) : null;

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
              onSelectRegion={basculerRegion}
            >
              {cartographie}
            </EnterpriseSalesReportView>
          ) : (
            <MinistryDistributionReportView
              rapport={rapport}
              regions={regionsReference}
              regionSelectionnee={region}
              onSelectRegion={basculerRegion}
            >
              {cartographie}
            </MinistryDistributionReportView>
          )}
        </>
      )}
    </div>
  );
}
