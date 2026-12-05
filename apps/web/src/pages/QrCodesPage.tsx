import { useCallback, useEffect, useMemo, useState } from 'react';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import QrCodeImage from '../components/products/QrCodeImage';
import { qrcodesApi, type QrActivationItem } from '../services/qrcodes.api';

const TAILLE_PAGE = 24;

export default function QrCodesPage() {
  const [qrcodes, setQrCodes] = useState<QrActivationItem[]>([]);
  const [recherche, setRecherche] = useState('');
  const [page, setPage] = useState(0);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');

  const charger = useCallback(() => {
    setChargement(true);
    setErreur('');
    void qrcodesApi
      .listerPourActivation()
      .then(setQrCodes)
      .catch((e: unknown) => {
        setErreur(e instanceof Error ? e.message : 'Impossible de charger les QR codes.');
      })
      .finally(() => setChargement(false));
  }, []);

  useEffect(() => {
    let actif = true;
    qrcodesApi
      .listerPourActivation()
      .then((items) => {
        if (actif) setQrCodes(items);
      })
      .catch((e: unknown) => {
        if (actif) {
          setErreur(e instanceof Error ? e.message : 'Impossible de charger les QR codes.');
        }
      })
      .finally(() => {
        if (actif) setChargement(false);
      });
    return () => {
      actif = false;
    };
  }, []);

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
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {qrcodesPage.map((qr) => (
                <article key={qr.id} className="flex flex-col items-center gap-3 rounded-xl border p-4 text-center">
                  <QrCodeImage
                    code={qr.code}
                    alt={`QR code du produit ${qr.numero_serie}`}
                    size={168}
                  />
                  <div>
                    <h2 className="font-semibold">{qr.numero_serie}</h2>
                    <p className="text-sm text-slate-600">{qr.modele || 'Modèle non renseigné'}</p>
                    <p className="mt-1 break-all font-mono text-xs text-slate-500">{qr.code}</p>
                    {qr.reference_lot && (
                      <p className="mt-1 text-xs text-slate-500">Lot : {qr.reference_lot}</p>
                    )}
                  </div>
                  <span className="status-pill">{qr.statut}</span>
                </article>
              ))}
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
