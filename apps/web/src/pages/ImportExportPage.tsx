import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import QrCodesTab from '../components/importexport/QrCodesTab';
import { fetchImportHistory, uploadImportFile, type ImportHistoryItem } from '../services/imports.api';

export default function ImportExportPage() {
  const [history, setHistory] = useState<ImportHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [codeEntreprise, setCodeEntreprise] = useState('PHAOS');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [resultSummary, setResultSummary] = useState<Awaited<ReturnType<typeof uploadImportFile>> | null>(null);

  const refresh = async () => {
    setHistoryLoading(true);
    try { setHistory(await fetchImportHistory()); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Erreur de chargement de l’historique'); }
    finally { setHistoryLoading(false); }
  };
  useEffect(() => { void refresh(); }, []);

  const importFile = async () => {
    if (!file) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await uploadImportFile(file, codeEntreprise);
      setResultSummary(result);
      setMessage(`Import créé. SHA-256 : ${result.empreinte_sha256}${result.est_doublon ? ' — Attention : cette empreinte existe déjà.' : ''}`);
      setFile(null);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Échec de l’import'); }
    finally { setBusy(false); }
  };

  return <WorkspaceLayout tag="· COOKTRACE — Import / Export">
    <h1>Import / Export</h1><p className="sub">Importez un fichier Excel ou CSV, vérifiez son empreinte puis relisez les lignes et leur conformité.</p>
    {error && <p role="alert" style={{ color: '#dc2626' }}>{error}</p>}{message && <p role="status" style={{ color: '#15803d', overflowWrap: 'anywhere' }}>{message}</p>}
    <section className="card import-upload-card" style={{ padding: 20, marginBottom: 20 }}><h2>Nouvel import</h2>
      <label>Fichier (.xlsx, .xls, .csv) <input type="file" accept=".xlsx,.xls,.csv" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
      <label style={{ display: 'block', marginTop: 12 }}>Code entreprise <input value={codeEntreprise} onChange={e => setCodeEntreprise(e.target.value)} maxLength={10} /></label>
      <button className="btn" disabled={!file || busy} onClick={() => void importFile()} style={{ marginTop: 14 }}>{busy ? 'Import en cours…' : 'Importer et analyser'}</button>
    </section>
    {resultSummary?.conformite && <section className="import-summary" aria-label="Résumé de conformité">
      <article className="card"><span>Total analysé</span><strong>{resultSummary.conformite.total_produits}</strong></article>
      <article className="card"><span>CONFORME</span><strong className="metric-green">{resultSummary.conformite.nb_conformes}</strong></article>
      <article className="card"><span>NON_CONFORME_MINEUR</span><strong className="metric-amber">{resultSummary.conformite.nb_non_conformes_mineur}</strong></article>
      <article className="card"><span>NON_CONFORME_MAJEUR</span><strong className="metric-red">{resultSummary.conformite.nb_non_conformes_majeur}</strong></article>
    </section>}
    {resultSummary && <aside role={resultSummary.est_doublon ? 'alert' : 'status'} className={`import-result ${resultSummary.est_doublon ? 'duplicate' : ''}`}>
      <div><strong>{resultSummary.est_doublon ? 'Empreinte déjà importée' : 'Fichier analysé'}</strong><span>SHA-256 : <code>{resultSummary.empreinte_sha256}</code></span></div>
      {resultSummary.est_doublon && <p>Ce fichier porte la même empreinte qu’un import précédent. Vérifiez l’historique avant de poursuivre.</p>}
      <Link className="btn primary" to={`/admin/imports/${resultSummary.import_id}/review`}>Ouvrir le tableau et le brouillon</Link>
    </aside>}
    <section className="card" style={{ padding: 20 }}><h2>Historique des imports</h2><div style={{ overflowX: 'auto' }}><table><thead><tr><th>Fichier</th><th>SHA-256</th><th>Lignes</th><th>Statut</th><th>Date</th><th>Actions</th></tr></thead><tbody>
      {history.map(item => <tr key={item.id}><td>{item.nom_fichier}</td><td style={{ maxWidth: 260, overflowWrap: 'anywhere' }}>{item.empreinte_fichier}</td><td>{item.nombre_lignes}</td><td>{item.statut}</td><td>{new Date(item.date_creation).toLocaleString()}</td><td><Link to={`/admin/imports/${item.id}/review`}>Ouvrir l’aperçu</Link></td></tr>)}
      {!history.length && <tr><td colSpan={6} className="empty-cell">{historyLoading ? 'Chargement de l’historique…' : 'Aucun produit importé.'}</td></tr>}</tbody></table></div>
    </section>
    {/* Section Import / Export → QR CODES : données exclusivement issues de la base */}
    <section className="card qr-codes-section" style={{ padding: 20, marginTop: 20 }} aria-label="QR CODES">
      <h2>QR CODES</h2>
      <QrCodesTab />
    </section>
  </WorkspaceLayout>;
}
