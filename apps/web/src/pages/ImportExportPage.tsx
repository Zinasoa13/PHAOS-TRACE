import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import TopBar from '../components/layout/TopBar';
import Sidebar from '../components/layout/Sidebar';
import Footer from '../components/layout/Footer';
import { fetchImportHistory, uploadImportFile, type ImportHistoryItem } from '../services/imports.api';

export default function ImportExportPage() {
  const navigate = useNavigate();
  const [history, setHistory] = useState<ImportHistoryItem[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [codeEntreprise, setCodeEntreprise] = useState('PHAOS');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const refresh = async () => setHistory(await fetchImportHistory());
  useEffect(() => { void refresh().catch((e: unknown) => setError(e instanceof Error ? e.message : 'Erreur de chargement')); }, []);

  const importFile = async () => {
    if (!file) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await uploadImportFile(file, codeEntreprise);
      setMessage(`Import créé. SHA-256 : ${result.empreinte_sha256}${result.est_doublon ? ' — Attention : cette empreinte existe déjà.' : ''}`);
      setFile(null);
      await refresh();
      navigate(`/admin/imports/${result.import_id}/review`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Échec de l’import'); }
    finally { setBusy(false); }
  };

  return <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}><TopBar admin /><div className="shell"><Sidebar /><main className="main"><div className="container">
    <h1>Import / Export</h1><p className="sub">Importez un fichier Excel ou CSV, vérifiez son empreinte puis relisez les lignes et leur conformité.</p>
    {error && <p role="alert" style={{ color: '#dc2626' }}>{error}</p>}{message && <p role="status" style={{ color: '#15803d', overflowWrap: 'anywhere' }}>{message}</p>}
    <section className="card" style={{ padding: 20, marginBottom: 20 }}><h2>Nouvel import</h2>
      <label>Fichier (.xlsx, .xls, .csv) <input type="file" accept=".xlsx,.xls,.csv" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
      <label style={{ display: 'block', marginTop: 12 }}>Code entreprise <input value={codeEntreprise} onChange={e => setCodeEntreprise(e.target.value)} maxLength={10} /></label>
      <button className="btn" disabled={!file || busy} onClick={() => void importFile()} style={{ marginTop: 14 }}>{busy ? 'Import en cours…' : 'Importer et analyser'}</button>
    </section>
    <section className="card" style={{ padding: 20 }}><h2>Historique des imports</h2><div style={{ overflowX: 'auto' }}><table><thead><tr><th>Fichier</th><th>SHA-256</th><th>Lignes</th><th>Statut</th><th>Date</th><th>Actions</th></tr></thead><tbody>
      {history.map(item => <tr key={item.id}><td>{item.nom_fichier}</td><td style={{ maxWidth: 260, overflowWrap: 'anywhere' }}>{item.empreinte_fichier}</td><td>{item.nombre_lignes}</td><td>{item.statut}</td><td>{new Date(item.date_creation).toLocaleString()}</td><td><Link to={`/admin/imports/${item.id}/review`}>Ouvrir l’aperçu</Link></td></tr>)}
      {!history.length && <tr><td colSpan={6}>Aucun import enregistré.</td></tr>}</tbody></table></div>
    </section>
  </div></main></div><Footer /></div>;
}
