import { useCallback, useEffect, useMemo, useState } from 'react';
import { distributionsApi, type DistributionItem } from '../../services/distributions.api';
import KpiCard from '../ui/KpiCard';

function formaterMontant(valeur: number | null): string {
  if (valeur === null || valeur === undefined) return '—';
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'MGA', maximumFractionDigits: 0 }).format(valeur);
}

export default function DistributionTab() {
  const [distributions, setDistributions] = useState<DistributionItem[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');
  const [canal, setCanal] = useState<'TOUS' | 'gratuit' | 'subventionne'>('TOUS');
  const [recherche, setRecherche] = useState('');

  const charger = useCallback(async () => {
    setChargement(true);
    try {
      const data = await distributionsApi.lister(canal === 'TOUS' ? undefined : { canal });
      setDistributions(data);
      setErreur('');
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Impossible de charger les distributions.');
    } finally {
      setChargement(false);
    }
  }, [canal]);

  useEffect(() => { void charger(); }, [charger]);

  const filtrees = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    if (!q) return distributions;
    return distributions.filter((item) =>
      [item.beneficiaire, item.nom_projet, item.region, item.commune, item.district, item.produit?.numero_serie]
        .filter(Boolean)
        .some((valeur) => String(valeur).toLowerCase().includes(q)),
    );
  }, [distributions, recherche]);

  const compteurs = useMemo(() => ({
    total: distributions.length,
    gratuites: distributions.filter((item) => item.canal === 'gratuit').length,
    subventionnees: distributions.filter((item) => item.canal === 'subventionne').length,
    preuves: distributions.reduce((total, item) => total + (item.piecesPreuve?.length ?? 0), 0),
  }), [distributions]);

  return (
    <div className="space-y-5">
      <section className="grid g4">
        <KpiCard label="Distributions" value={compteurs.total} color="blue" note="Mouvements enregistrés" />
        <KpiCard label="Gratuites" value={compteurs.gratuites} color="green" note="Canal social / ONG" />
        <KpiCard label="Subventionnées" value={compteurs.subventionnees} color="orange" note="Canal projet / programme" />
        <KpiCard label="Preuves" value={compteurs.preuves} color="red" note="Photos et justificatifs" />
      </section>

      <section className="card" style={{ padding: 20 }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2>Distribution terrain</h2>
            <p className="sub" style={{ marginTop: 4 }}>
              Bénéficiaires, points de distribution, preuves et statuts de paiement issus des saisies mobiles.
            </p>
          </div>
          <button className="btn" onClick={() => void charger()} disabled={chargement}>
            {chargement ? 'Actualisation…' : 'Actualiser'}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Rechercher (bénéficiaire, projet, région, série)…"
            style={{ maxWidth: 340 }}
          />
          <select value={canal} onChange={(e) => setCanal(e.target.value as typeof canal)}>
            <option value="TOUS">Tous les canaux</option>
            <option value="gratuit">Distribution gratuite</option>
            <option value="subventionne">Distribution subventionnée</option>
          </select>
        </div>

        {erreur && <p role="alert" className="section-error mt-3">{erreur}</p>}

        <div style={{ overflowX: 'auto', marginTop: 14 }}>
          <table>
            <thead>
              <tr>
                <th>Date</th><th>Canal</th><th>Produit</th><th>Bénéficiaire</th><th>Projet</th>
                <th>Localisation</th><th>Montant</th><th>Paiement</th><th>Preuves</th>
              </tr>
            </thead>
            <tbody>
              {filtrees.map((item) => (
                <tr key={item.id}>
                  <td>{new Date(item.date_distribution).toLocaleString('fr-FR')}</td>
                  <td><span className={`status-pill ${item.canal === 'gratuit' ? 'green' : 'blue'}`}>{item.canal === 'gratuit' ? 'Gratuite' : 'Subventionnée'}</span></td>
                  <td className="mono">{item.produit?.numero_serie || '—'}</td>
                  <td>{`${item.prenom_beneficiaire} ${item.nom_beneficiaire}`.trim() || item.beneficiaire}</td>
                  <td>{item.nom_projet || '—'}<br /><small className="sub">{item.type_projet}</small></td>
                  <td>{[item.commune, item.district, item.region].filter(Boolean).join(' · ')}</td>
                  <td>{formaterMontant(item.prix)}</td>
                  <td>{item.statut_paiement === 'paye' ? 'Payé' : item.statut_paiement === 'en_attente' ? 'En attente' : 'N/A'}</td>
                  <td>{item.piecesPreuve?.length ? `${item.piecesPreuve.length} photo(s)` : '—'}</td>
                </tr>
              ))}
              {!filtrees.length && (
                <tr><td colSpan={9} className="empty-cell">{chargement ? 'Chargement des distributions…' : 'Aucune distribution enregistrée.'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
