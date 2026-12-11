import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import { fetchStockEntreprise, type StockEntrepriseSummary } from '../services/stock.api';
import { listEnterprises, type OrganisationDto } from '../services/entreprises.service';
import { produitsApi, type Produit } from '../services/produits.api';
import { useAuthStore } from '../store/auth.store';

export default function StockPage() {
  const [stock, setStock] = useState<StockEntrepriseSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [organisations, setOrganisations] = useState<OrganisationDto[]>([]);
  const [erreurOrganisations, setErreurOrganisations] = useState('');
  const [produits, setProduits] = useState<Produit[]>([]);
  const [erreurProduits, setErreurProduits] = useState('');
  const [organisationId, setOrganisationId] = useState('');
  const role = useAuthStore((state) => state.role)?.toUpperCase();
  const isSuperAdmin = role === 'SUPERADMIN';
  const isEntreprise = role === 'RESPONSABLE_ENTREPRISE';
  const location = useLocation();
  const basePath = location.pathname.startsWith('/company') ? '/company' : '/admin';

  const charger = useCallback(async (idOrganisation: string) => {
    setLoading(true);
    setError('');
    try {
      setStock(await fetchStockEntreprise(idOrganisation || undefined));
      if (isEntreprise) {
        try {
          setProduits(await produitsApi.lister());
          setErreurProduits('');
        } catch (e: unknown) {
          setErreurProduits(e instanceof Error ? e.message : 'Liste des produits indisponible.');
        }
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Chargement du stock impossible.');
    } finally {
      setLoading(false);
    }
  }, [isEntreprise]);

  useEffect(() => {
    void charger(organisationId);
  }, [charger, organisationId]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    let active = true;
    void listEnterprises()
      .then(({ data }) => {
        if (active) setOrganisations(data);
      })
      .catch((e: unknown) => {
        if (active) {
          setErreurOrganisations(
            e instanceof Error ? e.message : 'Liste des entreprises indisponible.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [isSuperAdmin]);

  const organisationSelectionnee = organisations.find(
    (organisation) => organisation.id === organisationId,
  );

  return (
    <WorkspaceLayout basePath={basePath} tag="· COOKTRACE — Stock Dolibarr">
      <header className="page-heading">
        <div>
          <h1>STOCK</h1>
          <p className="sub">
            Stock total {isSuperAdmin
              ? organisationSelectionnee?.name ?? 'de toutes les entreprises'
              : 'de votre entreprise'}{' '}
            calculé à partir des données synchronisées avec Dolibarr.
          </p>
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => void charger(organisationId)}
          disabled={loading}
        >
          {loading ? 'Actualisation…' : 'Actualiser'}
        </button>
      </header>

      {error && <div role="alert" className="section-error">{error}</div>}
      {erreurOrganisations && (
        <div role="alert" className="section-error">{erreurOrganisations}</div>
      )}
      {erreurProduits && (
        <div role="alert" className="section-error">{erreurProduits}</div>
      )}
      {isSuperAdmin && (
        <label className="field" style={{ maxWidth: 420, marginBottom: 20 }}>
          Entreprise
          <select
            value={organisationId}
            onChange={(event) => setOrganisationId(event.target.value)}
            disabled={loading}
          >
            <option value="">Toutes les entreprises</option>
            {organisations.map((organisation) => (
              <option key={organisation.id} value={organisation.id}>
                {organisation.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {stock && (
        <>
          {stock.erreurs_dolibarr.length > 0 && (
            <div role="status" className="section-error" style={{ marginBottom: 20 }}>
              {stock.erreurs_dolibarr.join(' ')}
            </div>
          )}
          <section className="import-summary" style={{ marginBottom: 20 }}>
            <article className="card">
              <span>Stock total {organisationSelectionnee?.name ?? (isSuperAdmin ? 'entreprises' : 'entreprise')}</span>
              <strong className="metric-green">{stock.total_stock}</strong>
            </article>
            <article className="card">
              <span>Produits suivis</span>
              <strong>{stock.total_produits}</strong>
            </article>
            <article className="card">
              <span>Source des données</span>
              <strong>{stock.source.toUpperCase()}</strong>
            </article>
          </section>

          <section className="card" style={{ padding: 20, overflowX: 'auto' }}>
            <h2>Détail du stock par lot</h2>
            {stock.lots.length === 0 ? (
              <p className="sub">Aucun lot en stock pour le moment.</p>
            ) : (
              <table className="table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Numéro de lot</th>
                    <th>Modèle</th>
                    <th>Entreprise</th>
                    <th>Produits</th>
                    <th>Unités locales</th>
                    <th>Stock Dolibarr</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {stock.lots.map((lot) => (
                    <tr key={`${lot.entreprise_id ?? 'sans-entreprise'}:${lot.numero_lot}`}>
                      <td><code>{lot.numero_lot}</code></td>
                      <td>{lot.modele}</td>
                      <td>{lot.entreprise_nom || '—'}</td>
                      <td>{lot.nombre_produits}</td>
                      <td>{lot.total_unites}</td>
                      <td><strong>{lot.stock_dolibarr}</strong></td>
                      <td>{lot.source_stock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          {isEntreprise && (
            <section className="card table-card" aria-label="Produits de l’entrepôt">
              <div className="section-heading">
                <h2>Produits de votre entrepôt</h2>
                <span className="cell-secondary">{produits.length.toLocaleString('fr-FR')} produit(s)</span>
              </div>
              {produits.length === 0 ? (
                <p className="sub">Aucun produit disponible dans l’entrepôt.</p>
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Numéro de série</th><th>Modèle</th><th>Lot</th><th>Statut stock</th><th>Unités</th></tr></thead>
                    <tbody>
                      {produits.map((produit) => (
                        <tr key={produit.id}>
                          <td><code>{produit.numero_serie}</code></td>
                          <td>{produit.modele}</td>
                          <td>{produit.reference_lot || produit.lotProduit?.code_lot || '—'}</td>
                          <td>{produit.statut_stock || '—'}</td>
                          <td>{(produit.unites ?? 0).toLocaleString('fr-FR')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </WorkspaceLayout>
  );
}
