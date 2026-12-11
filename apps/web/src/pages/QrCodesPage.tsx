import { useCallback, useEffect, useMemo, useState } from 'react';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import QrCodeImage from '../components/products/QrCodeImage';
import { qrcodesApi, type QrActivationItem } from '../services/qrcodes.api';
import { useAuthStore } from '../store/auth.store';

const TAILLE_PAGE = 24;

function formaterDate(value?: string): string {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(parsed);
}

export default function QrCodesPage() {
  const isEntreprise = useAuthStore((state) => state.role)?.toUpperCase() === 'RESPONSABLE_ENTREPRISE';
  const [qrcodes, setQrCodes] = useState<QrActivationItem[]>([]);
  const [recherche, setRecherche] = useState('');
  const [page, setPage] = useState(0);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');

  const charger = useCallback(() => {
    setChargement(true);
    setErreur('');
    const request = isEntreprise
      ? qrcodesApi.listerPourEntreprise()
      : qrcodesApi.listerPourActivation();
    void request
      .then(setQrCodes)
      .catch((e: unknown) => {
        setErreur(e instanceof Error ? e.message : 'Impossible de charger les QR codes.');
      })
      .finally(() => setChargement(false));
  }, [isEntreprise]);

  useEffect(() => {
    charger();
  }, [charger]);

  const qrcodesFiltres = useMemo(() => {
    const terme = recherche.trim().toLocaleLowerCase();
    if (!terme) return qrcodes;
    return qrcodes.filter((qr) =>
      [qr.numero_serie, qr.code, qr.modele, qr.reference_lot]
        .filter(Boolean)
        .some((valeur) => String(valeur).toLocaleLowerCase().includes(terme)),
    );
  }, [qrcodes, recherche]);
  const nombrePages = Math.ceil(qrcodesFiltres.length / TAILLE_PAGE);
  const qrcodesPage = qrcodesFiltres.slice(
    page * TAILLE_PAGE,
    (page + 1) * TAILLE_PAGE,
  );

  return (
    <WorkspaceLayout tag="· COOKTRACE — QR Code">
      <header className="page-heading">
        <div>
          <h1>QR Code</h1>
          <p className="sub">
            Les codes restent enregistrés en texte dans la base ; leurs images sont chargées depuis le stockage QR.
          </p>
        </div>
        <button type="button" className="btn" onClick={charger} disabled={chargement}>
          {chargement ? 'Actualisation…' : 'Actualiser'}
        </button>
      </header>

      <section className="card" style={{ padding: 20 }}>
        <label className="sr-only" htmlFor="recherche-qr">
          Rechercher par numéro de série, code, modèle ou lot
        </label>
        <input
          id="recherche-qr"
          type="search"
          value={recherche}
          onChange={(event) => {
            setRecherche(event.target.value);
            setPage(0);
          }}
          placeholder="Rechercher par numéro de série, code, modèle ou lot…"
          style={{ maxWidth: 480 }}
        />

        {erreur && <p role="alert" className="section-error">{erreur}</p>}
        {chargement && <p role="status">Chargement des QR codes…</p>}
        {!chargement && !erreur && qrcodesFiltres.length === 0 && (
          <p className="sub">Aucun QR code trouvé.</p>
        )}

        {!chargement && qrcodesPage.length > 0 && (
          <>
            <div className="mt-5 table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>QR Code</th>
                    <th>Produit</th>
                    <th>Lot</th>
                    <th>Statut</th>
                    <th>Date d’activation / création</th>
                  </tr>
                </thead>
                <tbody>
                  {qrcodesPage.map((qr) => (
                    <tr key={qr.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <QrCodeImage code={qr.code} alt={`QR code ${qr.numero_serie}`} size={48} />
                          <code className="break-all text-xs">{qr.code}</code>
                        </div>
                      </td>
                      <td>
                        <strong>{qr.numero_serie}</strong>
                        <div className="cell-secondary">{qr.modele || 'Modèle non renseigné'}</div>
                      </td>
                      <td>{qr.reference_lot || '—'}</td>
                      <td><span className="status-pill">{qr.statut}</span></td>
                      <td>{formaterDate(qr.date_activation || qr.date_generation)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {nombrePages > 1 && (
              <nav className="mt-5 flex items-center justify-center gap-3" aria-label="Pagination des QR codes">
                <button
                  type="button"
                  className="btn"
                  disabled={page === 0}
                  onClick={() => setPage((valeur) => valeur - 1)}
                >
                  Précédent
                </button>
                <span aria-live="polite">
                  Page {page + 1} sur {nombrePages}
                </span>
                <button
                  type="button"
                  className="btn"
                  disabled={page + 1 >= nombrePages}
                  onClick={() => setPage((valeur) => valeur + 1)}
                >
                  Suivant
                </button>
              </nav>
            )}
          </>
        )}
      </section>
    </WorkspaceLayout>
  );
}
