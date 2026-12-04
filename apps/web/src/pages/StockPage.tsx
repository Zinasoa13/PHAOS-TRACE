import { useEffect, useState } from 'react';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import { fetchStockEntreprise, type StockEntrepriseSummary } from '../services/stock.api';

export default function StockPage() {
  const [stock, setStock] = useState<StockEntrepriseSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const charger = async () => {
    setLoading(true);
    setError('');
    try {
      setStock(await fetchStockEntreprise());
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Chargement du stock impossible.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void charger();
  }, []);

  return (
    <WorkspaceLayout tag="· COOKTRACE — Stock Dolibarr">
      <header className="page-heading">
        <div>
          <h1>STOCK</h1>
          <p className="sub">Suivi du stock total de l&apos;entreprise calculé à partir des unités synchronisées avec Dolibarr.</p>
        </div>
        <button type="button" className="btn" onClick={() => void charger()} disabled={loading}>
          {loading ? 'Actualisation…' : 'Actualiser'}
        </button>
      </header>

      {error && <div role="alert" className="section-error">{error}</div>}

      {stock && (
        <>
          <section className="import-summary" style={{ marginBottom: 20 }}>
            <article className="card">
              <span>Stock total entreprise</span>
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
                    <tr key={lot.numero_lot}>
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
        </>
      )}
    </WorkspaceLayout>
  );
}
