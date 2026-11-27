import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { produitsApi, type Produit } from '../services/produits.api';

export default function ProduitDetailPage() {
  const { id = '' } = useParams();
  const [produit, setProduit] = useState<Produit | null>(null);
  const [erreur, setErreur] = useState('');
  useEffect(() => {
    let actif = true;
    produitsApi.obtenir(id).then((p) => { if (actif) setProduit(p); })
      .catch((e: Error) => { if (actif) setErreur(e.message); });
    return () => { actif = false; };
  }, [id]);

  if (erreur) return <main className="mx-auto max-w-3xl p-6"><p role="alert">{erreur}</p><Link to="/">Retour</Link></main>;
  if (!produit) return <main className="p-6" aria-live="polite">Chargement de la fiche produit…</main>;
  const lignes: [string, string | number | undefined][] = [
    ['Numéro de série', produit.numero_serie], ['Modèle', produit.modele], ['Catégorie', produit.categorie],
    ['Combustible', produit.combustible], ['Matériau', produit.materiau], ['Dimensions', produit.dimensions],
    ['Prix indicatif', produit.prix_indicatif], ['Masse', produit.masse], ['Rendement', produit.rendement],
    ['Économie de combustible', produit.economie_combustible], ['Conformité', produit.statut_conformite],
    ['Stock', produit.statut_stock], ['Code QR', produit.codeQr?.code],
  ];
  return <main className="mx-auto max-w-3xl p-6">
    <Link to="/" className="text-blue-700">← Retour</Link>
    <h1 className="mb-5 mt-4 text-2xl font-semibold">Fiche produit</h1>
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">{lignes.filter(([, v]) => v !== undefined && v !== null).map(([label, value]) =>
      <div key={label} className="rounded-lg border p-4"><dt className="text-sm text-slate-500">{label}</dt><dd className="font-medium">{value}</dd></div>
    )}</dl>
  </main>;
}
