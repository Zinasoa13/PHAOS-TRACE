import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { produitsApi, type Produit } from '../../services/produits.api';
import QrCodeImage from './QrCodeImage';

export default function RechercheProduitDebounce() {
  const [query, setQuery] = useState('');
  const [resultats, setResultats] = useState<Produit[]>([]);
  const [erreur, setErreur] = useState('');
  const [chargement, setChargement] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const valeur = query.trim();
    if (!valeur) {
      setResultats([]);
      setErreur('');
      return;
    }
    let annule = false;
    const timer = window.setTimeout(async () => {
      setChargement(true);
      try {
        const produits = await produitsApi.rechercher(valeur);
        if (!annule) { setResultats(produits); setErreur(''); }
      } catch (e) {
        if (!annule) {
          setResultats([]);
          setErreur((e as Error).message === 'Produit non trouvé' ? 'Aucun produit trouvé' : 'Recherche indisponible');
        }
      } finally { if (!annule) setChargement(false); }
    }, 300);
    return () => { annule = true; window.clearTimeout(timer); };
  }, [query]);

  return (
    <div className="relative w-full max-w-xl">
      <label className="sr-only" htmlFor="recherche-produit">Rechercher un produit</label>
      <input id="recherche-produit" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Numéro de série (ex. PM07)" autoComplete="off"
        className="w-full rounded-lg border border-slate-300 px-4 py-3" />
      {(chargement || erreur || resultats.length > 0) && (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border bg-white shadow-lg" role="listbox">
          {chargement && <li className="p-3 text-slate-500">Recherche…</li>}
          {!chargement && erreur && <li className="p-3 text-slate-600">{erreur}</li>}
          {!chargement && resultats.map((produit) => (
            <li key={produit.id} role="option" aria-selected="false">
              <button className="w-full p-3 text-left hover:bg-slate-50" onClick={() => navigate(`/products/${produit.id}`)}>
                <span className="flex items-center gap-3">
                  {produit.codeQr?.code && (
                    <QrCodeImage
                      code={produit.codeQr.code}
                      alt={`QR code du produit ${produit.numero_serie}`}
                      size={48}
                    />
                  )}
                  <span>
                    <span className="block font-medium">{produit.numero_serie}</span>
                    <span className="text-sm text-slate-500">{produit.modele}</span>
                    <span className="mt-1 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-blue-50 px-2 py-1 text-blue-800">Stock : {produit.statut_stock || 'inconnu'}</span>{produit.statut_vente && <span className="rounded-full bg-purple-50 px-2 py-1 text-purple-800">{produit.statut_vente}</span>}<span className={`rounded-full px-2 py-1 ${produit.codeQr?.statut === 'active' ? 'bg-emerald-50 text-emerald-800' : produit.codeQr?.statut === 'bloque' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-800'}`}>QR : {produit.codeQr?.statut || 'non attribué'}</span>{produit.reference_lot && <span className="rounded-full bg-slate-100 px-2 py-1 text-slate-700">Lot : {produit.reference_lot}</span>}</span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
