import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { produitsApi, type ProduitDetails, type ProductHistoryEvent } from '../services/produits.api';
import ProductHistoryTimeline from '../components/products/ProductHistoryTimeline';
import CarteTrajetProduit from '../components/products/CarteTrajetProduit';

export default function ProduitDetailPage() {
  const { id = '' } = useParams();
  const [produit, setProduit] = useState<ProduitDetails | null>(null);
  const [erreur, setErreur] = useState('');
  const [historique, setHistorique] = useState<ProductHistoryEvent[]>([]);
  const [historiqueEnCours, setHistoriqueEnCours] = useState(true);
  const [erreurHistorique, setErreurHistorique] = useState('');
  useEffect(() => {
    let actif = true;
    setHistoriqueEnCours(true);
    setErreurHistorique('');
    produitsApi.obtenir(id).then((p) => { if (actif) setProduit(p); })
      .catch((e: Error) => { if (actif) setErreur(e.message); });
    produitsApi.obtenirHistorique(id)
      .then((events) => { if (actif) setHistorique(events); })
      .catch((e: Error) => { if (actif) setErreurHistorique(e.message); })
      .finally(() => { if (actif) setHistoriqueEnCours(false); });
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
    ['Statut du QR', produit.codeQr?.statut], ['Référence lot', produit.reference_lot],
    ['Lot produit', produit.lotProduit?.code_lot], ['Fichier d’import', produit.lotImport?.nom_fichier],
    ['Statut de l’import', produit.lotImport?.statut],
  ];
  return <main className="mx-auto max-w-3xl p-6">
    <Link to="/" className="text-blue-700">← Retour</Link>
    <h1 className="mb-5 mt-4 text-2xl font-semibold">Fiche produit</h1>
    {produit.dolibarr_indisponible && <aside role="status" className="mb-5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950">
      {produit.message_information || 'Données commerciales Dolibarr indisponibles. Les données locales PHAOS sont affichées.'}
    </aside>}
    <section className="mb-6 rounded-xl border border-blue-200 bg-blue-50/50 p-5">
      <h2 className="mb-3 text-lg font-semibold">Informations commerciales</h2>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><dt className="text-sm text-slate-500">Libellé</dt><dd className="font-medium">{produit.donnees_commerciales.libelle || 'Non renseigné'}</dd></div>
        <div><dt className="text-sm text-slate-500">Prix de référence</dt><dd className="font-medium">{produit.donnees_commerciales.prix_reference ?? 'Non renseigné'}</dd></div>
        {produit.donnees_commerciales.reference && <div><dt className="text-sm text-slate-500">Référence Dolibarr</dt><dd className="font-medium">{produit.donnees_commerciales.reference}</dd></div>}
        <div className="sm:col-span-2"><dt className="text-sm text-slate-500">Description</dt><dd className="whitespace-pre-wrap">{produit.donnees_commerciales.description || 'Aucune description'}</dd></div>
      </dl>
    </section>
    <h2 className="mb-3 text-lg font-semibold">Traçabilité et caractéristiques PHAOS</h2>
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">{lignes.filter(([, v]) => v !== undefined && v !== null).map(([label, value]) =>
      <div key={label} className="rounded-lg border p-4"><dt className="text-sm text-slate-500">{label}</dt><dd className="font-medium">{value}</dd></div>
    )}</dl>
    <section className="mt-8">
      <h2 className="mb-4 text-xl font-semibold">Historique et traçabilité</h2>
      <ProductHistoryTimeline evenements={historique} chargement={historiqueEnCours} erreur={erreurHistorique} />
    </section>
    <CarteTrajetProduit produitId={produit.id} />
  </main>;
}
