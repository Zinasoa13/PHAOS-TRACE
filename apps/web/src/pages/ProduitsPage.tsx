import { useEffect, useState } from 'react';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import { previewImportProductsFile } from '../services/imports.api';
import { produitsApi, type Produit } from '../services/produits.api';

interface ProduitBrouillon {
  numero_serie: string;
  numero_lot: string;
  entreprise?: string;
  categorie?: string;
  modele: string;
  combustible?: string;
  materiau?: string;
  prix_indicatif?: number;
  masse?: number;
  rendement?: number;
  economie_combustible?: number;
  dimensions?: string;
  unites: number;
  statut_conformite?: string;
  score_risque?: number;
  motifs_non_conformite?: string[];
  code_qr?: string | null;
  statut_qr: string;
  id_produit_dolibarr?: string | null;
  dolibarr_synchronise?: boolean;
  dolibarr_erreur?: string;
}

const DRAFT_STORAGE_KEY = 'phaos_import_produits_brouillon';

export default function ProduitsPage() {
  const [file, setFile] = useState<File | null>(null);
  const [codeEntreprise, setCodeEntreprise] = useState('PHAOS');
  const [nomFichier, setNomFichier] = useState('import_produits.xlsx');
  const [brouillon, setBrouillon] = useState<ProduitBrouillon[]>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ProduitBrouillon[]) : [];
    } catch {
      return [];
    }
  });
  const [produitsEnBase, setProduitsEnBase] = useState<Produit[]>([]);
  const [busyPreview, setBusyPreview] = useState(false);
  const [busyValidate, setBusyValidate] = useState(false);
  const [loadingDb, setLoadingDb] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const chargerProduitsEnBase = async () => {
    setLoadingDb(true);
    try {
      setProduitsEnBase(await produitsApi.lister());
    } catch {
      setProduitsEnBase([]);
    } finally {
      setLoadingDb(false);
    }
  };

  useEffect(() => {
    void chargerProduitsEnBase();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(brouillon));
    } catch {
      // Ignore storage quota errors
    }
  }, [brouillon]);

  const handleImporterBrouillon = async () => {
    if (!file) return;
    setBusyPreview(true);
    setError('');
    setMessage('');
    try {
      const res = await previewImportProductsFile(file, codeEntreprise);
      setNomFichier(res.nom_fichier);
      setBrouillon(res.produits);
      setMessage(
        `${res.produits.length} produit(s) chargé(s) en brouillon avec numéro de série et numéro de lot générés (aucune sauvegarde auto en base).`,
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur lors du parsing du fichier.');
    } finally {
      setBusyPreview(false);
    }
  };

  const handleGenererQrEnMasse = () => {
    if (brouillon.length === 0) return;
    setBrouillon((prev) =>
      prev.map((p) => ({
        ...p,
        code_qr: p.code_qr || `QR-${p.numero_serie}`,
        statut_qr: 'genere',
      })),
    );
    setMessage(`${brouillon.length} QR code(s) généré(s) en mémoire. Cliquez sur « Valider » pour enregistrer en base et synchroniser Dolibarr.`);
  };

  const handleValider = async () => {
    if (brouillon.length === 0) return;
    setBusyValidate(true);
    setError('');
    setMessage('');
    try {
      const res = await produitsApi.validerImportProduits(
        brouillon as unknown as Array<Record<string, unknown>>,
        nomFichier,
      );
      setBrouillon(
        res.produits.map((p) => ({
          numero_serie: p.dolibarr.numero_serie || p.numero_serie,
          numero_lot: p.dolibarr.numero_lot || p.numero_lot,
          modele: p.dolibarr.modele || p.modele,
          unites: p.dolibarr.unites ?? p.unites,
          code_qr: p.code_qr,
          statut_qr: p.statut_qr,
          id_produit_dolibarr: p.dolibarr.id_produit_dolibarr,
          dolibarr_synchronise: p.dolibarr.dolibarr_synchronise,
          dolibarr_erreur: p.dolibarr.dolibarr_erreur,
        })),
      );
      setMessage(`${res.total} produit(s) validé(s) : QR codes enregistrés en base et fiches Dolibarr synchronisées.`);
      await chargerProduitsEnBase();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Échec de la validation.');
    } finally {
      setBusyValidate(false);
    }
  };

  const qrTousGeneres = brouillon.length > 0 && brouillon.every((p) => Boolean(p.code_qr));

  return (
    <WorkspaceLayout tag="· COOKTRACE — Produits">
      <header className="page-heading">
        <div>
          <h1>Produits (Import, QR Codes &amp; Dolibarr)</h1>
          <p className="sub">
            Importez le fichier produits (génération automatique des numéros de série et de lot sans sauvegarde auto), générez les QR codes en masse puis validez.
          </p>
        </div>
      </header>

      {error && <div role="alert" className="section-error">{error}</div>}
      {message && <div role="status" className="card" style={{ padding: 12, color: '#15803d', marginBottom: 16 }}>{message}</div>}

      <section className="card" style={{ padding: 20, marginBottom: 20 }}>
        <h2>1. Importer un fichier produits (brouillon)</h2>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label>
            Fichier (.xlsx, .xls, .csv)
            <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} style={{ display: 'block', marginTop: 4 }} />
          </label>
          <label>
            Code entreprise
            <input value={codeEntreprise} onChange={(e) => setCodeEntreprise(e.target.value)} maxLength={10} style={{ display: 'block', marginTop: 4 }} />
          </label>
          <button type="button" className="btn primary" disabled={!file || busyPreview} onClick={() => void handleImporterBrouillon()}>
            {busyPreview ? 'Analyse en cours…' : 'Charger les produits'}
          </button>
          {brouillon.length > 0 && (
            <button type="button" className="btn" onClick={() => { setBrouillon([]); setMessage(''); }}>
              Vider le brouillon
            </button>
          )}
        </div>
      </section>

      <section className="card" style={{ padding: 20, marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
          <h2 style={{ margin: 0 }}>2. Aperçu des produits importés ({brouillon.length})</h2>
          <button
            type="button"
            className="btn primary"
            disabled={brouillon.length === 0 || busyValidate}
            onClick={handleGenererQrEnMasse}
          >
            Générer QR code en masse
          </button>
        </div>

        {brouillon.length === 0 ? (
          <p className="sub">Aucun produit en brouillon. Chargez un fichier Excel/CSV ci-dessus.</p>
        ) : (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Numéro de série</th>
                    <th>Numéro de lot</th>
                    <th>Modèle</th>
                    <th>Unités</th>
                    <th>Conformité</th>
                    <th>Code QR</th>
                    <th>Statut QR</th>
                    <th>ID Dolibarr</th>
                  </tr>
                </thead>
                <tbody>
                  {brouillon.map((p) => (
                    <tr key={p.numero_serie}>
                      <td><code>{p.numero_serie}</code></td>
                      <td><code>{p.numero_lot}</code></td>
                      <td>{p.modele}</td>
                      <td>{p.unites ?? 1}</td>
                      <td>{p.statut_conformite || '—'}</td>
                      <td><code>{p.code_qr || '—'}</code></td>
                      <td>{p.statut_qr}</td>
                      <td>
                        <code>{p.id_produit_dolibarr || (p.dolibarr_erreur ? 'Erreur' : '—')}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button
                type="button"
                className="btn primary"
                disabled={busyValidate || !qrTousGeneres}
                onClick={() => void handleValider()}
              >
                {busyValidate ? 'Validation & synchro Dolibarr…' : 'Valider'}
              </button>
            </div>
          </>
        )}
      </section>

      <section className="card" style={{ padding: 20 }}>
        <h2>3. Produits enregistrés en base ({produitsEnBase.length})</h2>
        {loadingDb ? (
          <p className="sub">Chargement…</p>
        ) : produitsEnBase.length === 0 ? (
          <p className="sub">Aucun produit validé en base.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Numéro de série</th>
                  <th>Numéro de lot</th>
                  <th>Modèle</th>
                  <th>Unités</th>
                  <th>Code QR (DB)</th>
                  <th>Statut QR</th>
                  <th>Statut stock</th>
                </tr>
              </thead>
              <tbody>
                {produitsEnBase.map((p) => (
                  <tr key={p.id}>
                    <td><code>{p.numero_serie}</code></td>
                    <td><code>{p.lotProduit?.code_lot || p.reference_lot || '—'}</code></td>
                    <td>{p.modele}</td>
                    <td>{p.unites ?? 1}</td>
                    <td><code>{p.codeQr?.code || '—'}</code></td>
                    <td>{p.codeQr?.statut || '—'}</td>
                    <td>{p.statut_stock || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </WorkspaceLayout>
  );
}
