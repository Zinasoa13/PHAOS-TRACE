import { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import { previewImportProductsFile } from '../services/imports.api';
import { produitsApi, type Produit } from '../services/produits.api';
import { qrcodesApi } from '../services/qrcodes.api';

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
  payload_qr?: string;
  url_image_qr?: string | null;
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
  const [lotSelectionne, setLotSelectionne] = useState('');
  const [lotImportSuppression, setLotImportSuppression] = useState('');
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
  const [busyQr, setBusyQr] = useState(false);
  const [busyValidate, setBusyValidate] = useState(false);
  const [busyDelete, setBusyDelete] = useState(false);
  const [loadingDb, setLoadingDb] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const lotsBrouillon = useMemo(
    () => Array.from(new Set(brouillon.map((produit) => produit.numero_lot).filter(Boolean))),
    [brouillon],
  );
  const produitsDuLot = brouillon.filter(
    (produit) => produit.numero_lot === lotSelectionne,
  );
  const lotsImportesEnBase = useMemo(() => {
    const lots = new Map<string, { id: string; nom_fichier: string }>();
    for (const produit of produitsEnBase) {
      const lot = produit.lotImport;
      if (!lot?.id) continue;
      if (!lots.has(lot.id)) {
        lots.set(lot.id, { id: lot.id, nom_fichier: lot.nom_fichier });
      }
    }
    return Array.from(lots.values());
  }, [produitsEnBase]);

  useEffect(() => {
    if (brouillon.length === 0) {
      if (lotSelectionne) setLotSelectionne('');
      return;
    }
    if (!lotsBrouillon.includes(lotSelectionne)) {
      setLotSelectionne(brouillon[0].numero_lot);
    }
  }, [brouillon, lotSelectionne, lotsBrouillon]);

  useEffect(() => {
    if (lotsImportesEnBase.length === 0) {
      if (lotImportSuppression) setLotImportSuppression('');
      return;
    }
    if (!lotsImportesEnBase.some((lot) => lot.id === lotImportSuppression)) {
      setLotImportSuppression(lotsImportesEnBase[0].id);
    }
  }, [lotImportSuppression, lotsImportesEnBase]);

  const chargerProduitsEnBase = async () => {
    setLoadingDb(true);
    try {
      setProduitsEnBase(await produitsApi.lister());
      setError('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur lors du chargement des produits.');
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
      setLotSelectionne(res.produits[0]?.numero_lot ?? '');
      setMessage(
        `${res.produits.length} produit(s) chargé(s) en brouillon avec numéro de série et numéro de lot générés (aucune sauvegarde auto en base).`,
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur lors du parsing du fichier.');
    } finally {
      setBusyPreview(false);
    }
  };

  const handleGenererQrEnMasse = async () => {
    if (!lotSelectionne || produitsDuLot.length === 0) return;
    setBusyQr(true);
    setError('');
    setMessage('');
    try {
      const result = await qrcodesApi.previsualiserBatch(
        produitsDuLot.map((p) => p.numero_serie),
        lotSelectionne,
      );
      if (result.reference_lot !== lotSelectionne) {
        throw new Error('La réponse QR ne correspond pas au lot sélectionné.');
      }
      const qrcodesParSerie = new Map(
        result.qrcodes.map((qr) => [qr.numero_serie, qr]),
      );
      const codes = new Set(result.qrcodes.map((qr) => qr.code));
      const payloads = new Set(result.qrcodes.map((qr) => qr.payload));
      if (
        qrcodesParSerie.size !== produitsDuLot.length ||
        codes.size !== produitsDuLot.length ||
        payloads.size !== produitsDuLot.length ||
        produitsDuLot.some((produit) => !qrcodesParSerie.has(produit.numero_serie))
      ) {
        throw new Error('Chaque produit du lot doit recevoir un QR code distinct.');
      }
      setBrouillon((prev) =>
        prev.map((produit) => {
          if (produit.numero_lot !== lotSelectionne) return produit;
          const qr = qrcodesParSerie.get(produit.numero_serie);
          if (!qr) return produit;
          return {
            ...produit,
            code_qr: qr.code,
            payload_qr: qr.payload,
            statut_qr: 'genere',
          };
        }),
      );
      setMessage(`${produitsDuLot.length} QR code(s) uniques générés en mémoire pour le lot ${lotSelectionne}. Cliquez sur « Valider » pour les enregistrer.`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Échec de la génération des QR codes.');
    } finally {
      setBusyQr(false);
    }
  };

  const handleValider = async () => {
    if (produitsDuLot.length === 0 || !qrTousGeneres) return;
    setBusyValidate(true);
    setError('');
    setMessage('');
    try {
      const res = await produitsApi.validerImportProduits(
        produitsDuLot as unknown as Array<Record<string, unknown>>,
        nomFichier,
      );
      const seriesValidees = new Set(produitsDuLot.map((produit) => produit.numero_serie));
      setBrouillon((prev) =>
        prev.filter(
          (produit) =>
            produit.numero_lot !== lotSelectionne ||
            !seriesValidees.has(produit.numero_serie),
        ),
      );
      await chargerProduitsEnBase();
      const echecsDolibarr = res.produits.filter(
        (produit) => !produit.dolibarr.dolibarr_synchronise,
      );
      if (echecsDolibarr.length > 0) {
        setMessage(
          `${res.total} produit(s) du lot ${lotSelectionne} validé(s) et QR enregistrés. ${echecsDolibarr.length} fiche(s) Dolibarr nécessitent une vérification.`,
        );
        setError(
          echecsDolibarr
            .map(
              (produit) =>
                `${produit.numero_serie} : ${produit.dolibarr.dolibarr_erreur || 'synchronisation échouée'}`,
            )
            .join('\n'),
        );
      } else {
        setMessage(
          `${res.total} produit(s) du lot ${lotSelectionne} validé(s) : QR codes enregistrés et fiches Dolibarr synchronisées.`,
        );
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Échec de la validation.');
    } finally {
      setBusyValidate(false);
    }
  };

  const handleSupprimerLotImport = async () => {
    const lot = lotsImportesEnBase.find(
      (item) => item.id === lotImportSuppression,
    );
    if (!lot || busyDelete) return;

    const confirmation = window.confirm(
      `Supprimer tous les produits du lot d’import « ${lot.nom_fichier} » de la base PHAOS et de Dolibarr ? Cette action est définitive.`,
    );
    if (!confirmation) return;

    setBusyDelete(true);
    setError('');
    setMessage('');
    try {
      const result = await produitsApi.supprimerProduitsImportes(lot.id);
      await chargerProduitsEnBase();
      setMessage(
        `${result.produits_supprimes} produit(s) supprimé(s) de la base PHAOS et de Dolibarr.`,
      );
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : 'Échec de la suppression du lot importé.',
      );
    } finally {
      setBusyDelete(false);
    }
  };

  const codesQrLot = produitsDuLot.map((produit) => produit.code_qr).filter(Boolean);
  const payloadsQrLot = produitsDuLot.map((produit) => produit.payload_qr).filter(Boolean);
  const qrTousGeneres =
    produitsDuLot.length > 0 &&
    payloadsQrLot.length === produitsDuLot.length &&
    codesQrLot.length === produitsDuLot.length &&
    new Set(codesQrLot).size === produitsDuLot.length &&
    new Set(payloadsQrLot).size === produitsDuLot.length;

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
          <label>
            Lot ciblé
            <select
              value={lotSelectionne}
              onChange={(event) => setLotSelectionne(event.target.value)}
              disabled={busyQr || busyValidate || lotsBrouillon.length === 0}
              style={{ display: 'block', marginTop: 4, minWidth: 240 }}
            >
              {lotsBrouillon.map((numeroLot) => (
                <option key={numeroLot} value={numeroLot}>
                  {numeroLot} ({brouillon.filter((p) => p.numero_lot === numeroLot).length})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn primary"
            disabled={produitsDuLot.length === 0 || busyValidate || busyQr}
            onClick={() => void handleGenererQrEnMasse()}
          >
            {busyQr ? 'Génération en cours…' : 'Générer QR code en masse'}
          </button>
        </div>

        {brouillon.length === 0 ? (
          <p className="sub">Aucun produit en brouillon. Chargez un fichier Excel/CSV ci-dessus.</p>
        ) : produitsDuLot.length === 0 ? (
          <p className="sub">Sélectionnez un lot pour afficher ses produits.</p>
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
                  {produitsDuLot.map((p) => (
                    <tr key={p.numero_serie}>
                      <td><code>{p.numero_serie}</code></td>
                      <td><code>{p.numero_lot}</code></td>
                      <td>{p.modele}</td>
                      <td>{p.unites ?? 1}</td>
                      <td>{p.statut_conformite || '—'}</td>
                      <td>
                        {p.payload_qr ? (
                          <QRCodeSVG value={p.payload_qr} size={72} aria-label={`QR code ${p.numero_serie}`} />
                        ) : p.url_image_qr ? (
                          <img src={p.url_image_qr} alt={`QR code ${p.numero_serie}`} width={72} height={72} />
                        ) : '—'}
                        {p.code_qr && <code style={{ display: 'block' }}>{p.code_qr}</code>}
                      </td>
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
                disabled={busyValidate || busyQr || !qrTousGeneres}
                onClick={() => void handleValider()}
              >
                {busyValidate ? 'Validation & synchro Dolibarr…' : 'Valider'}
              </button>
            </div>
          </>
        )}
      </section>

      <section className="card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0 }}>3. Produits enregistrés en base ({produitsEnBase.length})</h2>
          {lotsImportesEnBase.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
              <label>
                Lot d’import à supprimer
                <select
                  value={lotImportSuppression}
                  onChange={(event) => setLotImportSuppression(event.target.value)}
                  disabled={busyDelete || loadingDb}
                  style={{ display: 'block', marginTop: 4, minWidth: 240 }}
                >
                  {lotsImportesEnBase.map((lot) => (
                    <option key={lot.id} value={lot.id}>
                      {lot.nom_fichier}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn"
                disabled={busyDelete || loadingDb || !lotImportSuppression}
                onClick={() => void handleSupprimerLotImport()}
              >
                {busyDelete ? 'Suppression…' : 'Supprimer le lot de PHAOS et Dolibarr'}
              </button>
            </div>
          )}
        </div>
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
                  <th>ID Dolibarr</th>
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
                    <td><code>{p.id_produit_dolibarr || '—'}</code></td>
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
