import { useCallback, useEffect, useMemo, useState } from 'react';
import { MapPin, RefreshCw, RotateCcw, ShieldAlert, Trash2 } from 'lucide-react';
import WorkspaceLayout from '../../components/layout/WorkspaceLayout';
import Badge from '../../components/ui/Badge';
import PageHeader from '../../components/ui/PageHeader';
import {
  savService,
  type ArbitrageSavResponse,
  type SuiviUsageItem,
} from '../../services/sav.service';

export default function SavArbitrationPage() {
  const [suivis, setSuivis] = useState<SuiviUsageItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filtreCategorie, setFiltreCategorie] = useState<'' | 'incident' | 'utilisation'>('');
  const [motifDecision, setMotifDecision] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [historiqueArbitrages, setHistoriqueArbitrages] = useState<
    Record<string, ArbitrageSavResponse>
  >({});

  const charger = useCallback(async () => {
    setLoading(true);
    setErreur(null);
    try {
      const data = await savService.listerSuivisUsage();
      setSuivis(data);
      if (data.length > 0) {
        setSelectedId((prev) =>
          prev && data.some((d) => d.id === prev) ? prev : data[0].id,
        );
      } else {
        setSelectedId(null);
      }
    } catch (err: unknown) {
      setErreur(
        err instanceof Error
          ? err.message
          : "Impossible de charger les fiches de suivi d'usage SAV.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  const suivisFiltres = useMemo(() => {
    if (!filtreCategorie) return suivis;
    return suivis.filter((s) => s.categorie_suivi === filtreCategorie);
  }, [suivis, filtreCategorie]);

  const selected = useMemo(
    () => suivis.find((s) => s.id === selectedId) ?? null,
    [suivis, selectedId],
  );

  const handleArbitrer = async (decision: 'retour' | 'rebut') => {
    if (!selected) return;
    setErreur(null);
    setFeedback(null);

    if (!motifDecision.trim()) {
      setErreur('Veuillez saisir un motif décisionnel pour tracer l’arbitrage.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await savService.arbitrerSuiviUsage(selected.id, {
        decision,
        motif_decision: motifDecision.trim(),
        entrepot_id: selected.produit?.entrepot_id ?? undefined,
      });
      setHistoriqueArbitrages((prev) => ({ ...prev, [selected.id]: res }));
      setMotifDecision('');
      setFeedback(
        decision === 'retour'
          ? 'Arbitrage *Retour validé : le produit réintègre le stock (En stock).'
          : 'Arbitrage *Rebut validé : sortie de stock définitive et blocage irréversible produit/QR appliqués.',
      );
      await charger();
    } catch (err: unknown) {
      setErreur(
        err instanceof Error ? err.message : "Erreur lors de l'arbitrage SAV.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <WorkspaceLayout tag="· PHAOS TRACE — Arbitrage SAV">
      <PageHeader
        title="Revue de suivi d'usage & Arbitrage SAV"
        subtitle="Contrôlez la garantie (1 mois), instruisez les incidents terrain et arbitrez entre *Retour et *Rebut"
      />

      <div
        className="card"
        style={{
          padding: 14,
          marginBottom: 16,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <select
          value={filtreCategorie}
          onChange={(e) =>
            setFiltreCategorie(
              e.target.value as '' | 'incident' | 'utilisation',
            )
          }
          style={{
            padding: '8px 12px',
            borderRadius: 7,
            border: '1px solid var(--line)',
            background: 'var(--card-bg)',
            color: 'var(--ink)',
          }}
        >
          <option value="">Toutes les fiches ({suivis.length})</option>
          <option value="incident">Incidents uniquement</option>
          <option value="utilisation">Suivis d&apos;utilisation</option>
        </select>

        <button
          type="button"
          className="btn"
          onClick={() => void charger()}
          disabled={loading}
        >
          <RefreshCw size={14} /> Actualiser
        </button>
      </div>

      {erreur && (
        <div
          style={{
            padding: 12,
            borderRadius: 8,
            background: 'rgba(239,68,68,0.1)',
            border: '1px solid rgba(239,68,68,0.35)',
            color: '#f87171',
            marginBottom: 16,
          }}
        >
          {erreur}
        </div>
      )}

      {feedback && (
        <div
          style={{
            padding: 12,
            borderRadius: 8,
            background: 'rgba(16,185,129,0.12)',
            border: '1px solid rgba(16,185,129,0.35)',
            color: '#15803d',
            marginBottom: 16,
            fontWeight: 600,
          }}
        >
          {feedback}
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(280px, 1fr) minmax(360px, 1.4fr)',
          gap: 16,
          alignItems: 'start',
        }}
      >
        <div className="card" style={{ padding: 12, display: 'grid', gap: 8 }}>
          <h3 style={{ margin: '0 0 6px 0', fontSize: 15 }}>
            Dossiers de suivi ({suivisFiltres.length})
          </h3>
          {loading ? (
            <p className="sub">Chargement…</p>
          ) : suivisFiltres.length === 0 ? (
            <p className="sub">Aucun dossier à afficher.</p>
          ) : (
            suivisFiltres.map((item) => {
              const active = item.id === selectedId;
              const estIncident = item.categorie_suivi === 'incident';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  style={{
                    textAlign: 'left',
                    padding: 12,
                    borderRadius: 8,
                    border: active
                      ? '2px solid var(--accent, #2563eb)'
                      : '1px solid var(--line)',
                    background: active
                      ? 'rgba(37,99,235,0.06)'
                      : 'var(--card-bg)',
                    cursor: 'pointer',
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <strong className="mono" style={{ fontSize: 13 }}>
                      {item.produit?.numero_serie ?? item.produit_id}
                    </strong>
                    <Badge tone={estIncident ? 'red' : 'blue'}>
                      {estIncident ? 'Incident' : 'Utilisation'}
                    </Badge>
                  </div>
                  <div style={{ fontSize: 13 }}>
                    {item.id_menage} - {item.nom_menage}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {new Date(item.date_suivi).toLocaleString('fr-FR')} •{' '}
                    {'★'.repeat(item.satisfaction_etoiles)}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="card" style={{ padding: 18 }}>
          {!selected ? (
            <p className="sub">Sélectionnez un dossier pour l&apos;instruire.</p>
          ) : (
            <div style={{ display: 'grid', gap: 14 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <h3 style={{ margin: 0 }}>Instruction du dossier SAV</h3>
                <Badge
                  tone={
                    selected.categorie_suivi === 'incident' ? 'red' : 'blue'
                  }
                >
                  {selected.categorie_suivi === 'incident'
                    ? 'Incident signalé'
                    : "Suivi d'utilisation"}
                </Badge>
              </div>

              <div style={{ display: 'grid', gap: 6, fontSize: 14 }}>
                <div>
                  <strong>Produit :</strong>{' '}
                  <span className="mono">
                    {selected.produit?.numero_serie ?? selected.produit_id}
                  </span>{' '}
                  ({selected.produit?.modele ?? '—'}) • Statut actuel :{' '}
                  <Badge tone="grey">
                    {selected.produit?.statut_stock ?? '—'}
                  </Badge>
                </div>
                <div>
                  <strong>Ménage bénéficiaire :</strong> {selected.id_menage} -{' '}
                  {selected.nom_menage}
                </div>
                <div>
                  <strong>Sensibilisation réalisée :</strong>{' '}
                  {selected.sensibilisation_realisee ? 'Oui' : 'Non'} •{' '}
                  <strong>Satisfaction :</strong> {selected.satisfaction_etoiles}/5 ★
                </div>
                <div>
                  <strong>Constat :</strong>{' '}
                  {selected.categorie_suivi === 'incident'
                    ? selected.detail_incident ?? '—'
                    : selected.detail_utilisation ?? '—'}
                </div>
                <div>
                  <strong>GPS :</strong> {selected.latitude.toFixed(6)},{' '}
                  {selected.longitude.toFixed(6)}{' '}
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${selected.latitude}&mlon=${selected.longitude}#map=16/${selected.latitude}/${selected.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      marginLeft: 8,
                    }}
                  >
                    <MapPin size={14} /> Voir carte
                  </a>
                </div>
              </div>

              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  border: '1px solid var(--line)',
                  background: 'var(--soft, rgba(148,163,184,0.08))',
                }}
              >
                <strong style={{ display: 'block', marginBottom: 6 }}>
                  État de la garantie (1 mois)
                </strong>
                {selected.garantie ? (
                  <div style={{ display: 'grid', gap: 6, fontSize: 13 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <span>
                        Du{' '}
                        {new Date(
                          selected.garantie.date_activation,
                        ).toLocaleDateString('fr-FR')}{' '}
                        au{' '}
                        {new Date(
                          selected.garantie.date_expiration,
                        ).toLocaleDateString('fr-FR')}
                      </span>
                      <Badge
                        tone={
                          selected.garantie.statut === 'active'
                            ? 'green'
                            : 'red'
                        }
                      >
                        {selected.garantie.statut === 'active'
                          ? `Active (${selected.garantie.pourcentage_restant.toFixed(0)}%)`
                          : 'Expirée (0%)'}
                      </Badge>
                    </div>
                  </div>
                ) : (
                  <span style={{ fontSize: 13, color: 'var(--muted)' }}>
                    <ShieldAlert size={14} style={{ verticalAlign: 'middle' }} />{' '}
                    Aucune garantie enregistrée pour ce produit.
                  </span>
                )}
              </div>

              {historiqueArbitrages[selected.id] && (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: 'rgba(16,185,129,0.1)',
                    fontSize: 13,
                  }}
                >
                  <strong>Dernier arbitrage :</strong> *
                  {historiqueArbitrages[selected.id].decision === 'retour'
                    ? 'Retour'
                    : 'Rebut'}{' '}
                  — {historiqueArbitrages[selected.id].motif_decision} (
                  {new Date(
                    historiqueArbitrages[selected.id].date_arbitrage,
                  ).toLocaleString('fr-FR')}
                  )
                </div>
              )}

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    marginBottom: 6,
                  }}
                >
                  Motif décisionnel d&apos;arbitrage *
                </label>
                <textarea
                  rows={3}
                  value={motifDecision}
                  onChange={(e) => setMotifDecision(e.target.value)}
                  placeholder="Motif de la décision Superadmin (remise en stock ou déclassement)..."
                  style={{
                    width: '100%',
                    padding: 10,
                    borderRadius: 8,
                    border: '1px solid var(--line)',
                    background: 'var(--card-bg)',
                    color: 'var(--ink)',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn primary"
                  disabled={submitting}
                  onClick={() => void handleArbitrer('retour')}
                  style={{
                    backgroundColor: '#0f766e',
                    borderColor: '#0f766e',
                  }}
                >
                  <RotateCcw size={14} /> *Retour (Remise en stock)
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={submitting}
                  onClick={() => void handleArbitrer('rebut')}
                  style={{
                    backgroundColor: '#dc2626',
                    borderColor: '#dc2626',
                    color: '#ffffff',
                  }}
                >
                  <Trash2 size={14} /> *Rebut (Blocage définitif)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </WorkspaceLayout>
  );
}
