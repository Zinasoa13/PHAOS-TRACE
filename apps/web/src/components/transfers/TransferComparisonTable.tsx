import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Building2,
  PackageCheck,
  Scale,
  Calendar,
  MapPin,
} from 'lucide-react';
import type { TransfertItem } from '../../services/transfers.service';

interface TransferComparisonTableProps {
  transfert: TransfertItem;
}

export const TransferComparisonTable: React.FC<TransferComparisonTableProps> = ({
  transfert,
}) => {
  const quantiteExpediee = transfert.quantite_expediee ?? 0;
  const quantiteRecue = transfert.quantite_recue ?? 0;
  const ecart = quantiteRecue - quantiteExpediee;

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return '—';
    try {
      return new Date(dateStr).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  const formatGps = (lat?: number | null, lng?: number | null) => {
    if (lat === null || lat === undefined || lng === null || lng === undefined) {
      return 'Non géolocalisé';
    }
    return `${lat.toFixed(5)}°, ${lng.toFixed(5)}°`;
  };

  const produitsRecusIdsSet = new Set(
    (transfert.produits_recus_ids || []).concat(
      (transfert.produitsRecus || []).map((p) => p.id),
    ),
  );

  return (
    <div className="space-y-6">
      {/* ── Bandeau de synthèse des écarts ── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Quantité expédiée */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Quantité expédiée
            </span>
            <Building2 size={16} className="text-blue-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900">
              {quantiteExpediee}
            </span>
            <span className="text-sm font-medium text-slate-500">unités</span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Origine : <strong className="text-slate-700">{transfert.entrepotSource?.nom || 'Entrepôt source'}</strong>
          </p>
        </div>

        {/* Quantité reçue (brouillon) */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Quantité reçue (brouillon)
            </span>
            <PackageCheck size={16} className="text-indigo-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900">
              {quantiteRecue}
            </span>
            <span className="text-sm font-medium text-slate-500">unités</span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Destination : <strong className="text-slate-700">{transfert.entrepotDestination?.nom || 'Entrepôt cible'}</strong>
          </p>
        </div>

        {/* Écart calculé */}
        <div
          className={`rounded-xl border p-5 shadow-xs ${
            ecart === 0
              ? 'border-emerald-200 bg-emerald-50/70'
              : ecart < 0
              ? 'border-rose-200 bg-rose-50/70'
              : 'border-amber-200 bg-amber-50/70'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              Écart constaté
            </span>
            <Scale
              size={16}
              className={
                ecart === 0
                  ? 'text-emerald-600'
                  : ecart < 0
                  ? 'text-rose-600'
                  : 'text-amber-600'
              }
            />
          </div>
          <div className="flex items-baseline gap-2">
            <span
              className={`text-3xl font-black ${
                ecart === 0
                  ? 'text-emerald-700'
                  : ecart < 0
                  ? 'text-rose-700'
                  : 'text-amber-700'
              }`}
            >
              {ecart > 0 ? `+${ecart}` : ecart}
            </span>
            <span
              className={`text-sm font-bold ${
                ecart === 0
                  ? 'text-emerald-700'
                  : ecart < 0
                  ? 'text-rose-700'
                  : 'text-amber-700'
              }`}
            >
              {ecart === 0
                ? 'Conforme (aucun écart)'
                : ecart < 0
                ? 'Manquant(s)'
                : 'Surplus'}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs font-medium">
            {ecart === 0 ? (
              <span className="inline-flex items-center gap-1 text-emerald-800">
                <CheckCircle2 size={13} />
                Écart nul : prêt pour validation
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-rose-800">
                <AlertTriangle size={13} />
                Écart de {Math.abs(ecart)} unité(s) à justifier
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ── Comparaison en face-à-face des métadonnées logistiques ── */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
          <h3 className="text-sm font-bold text-slate-800">
            Détails des opérations logistiques (Expédition vs Réception)
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
          {/* Colonne Expédition */}
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-blue-500" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Opération d’expédition (Départ)
              </h4>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-slate-500 block">Entrepôt expéditeur</span>
                <span className="font-semibold text-slate-800">
                  {transfert.entrepotSource?.nom || '—'}
                </span>
                {transfert.entrepotSource?.libelle_lieu && (
                  <p className="text-slate-500 mt-0.5">{transfert.entrepotSource.libelle_lieu}</p>
                )}
              </div>

              <div>
                <span className="text-slate-500 block">Date et heure de départ</span>
                <span className="font-semibold text-slate-800 flex items-center gap-1.5 mt-0.5">
                  <Calendar size={13} className="text-slate-400" />
                  {formatDate(transfert.date_expedition)}
                </span>
              </div>

              <div>
                <span className="text-slate-500 block">Coordonnées GPS capturées</span>
                <span className="font-mono text-slate-800 flex items-center gap-1.5 mt-0.5">
                  <MapPin size={13} className="text-blue-500" />
                  {formatGps(transfert.latitude_expedition, transfert.longitude_expedition)}
                </span>
              </div>

              <div>
                <span className="text-slate-500 block">Preuves fournies</span>
                <span className="font-medium text-slate-700">
                  {transfert.photos_chargement?.length || 0} photo(s) de chargement
                  {transfert.photo_bon_enlevement ? ' · 1 bon d’enlèvement' : ''}
                </span>
              </div>
            </div>
          </div>

          {/* Colonne Réception */}
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Opération de réception (Arrivée constatée)
              </h4>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-slate-500 block">Entrepôt destinataire</span>
                <span className="font-semibold text-slate-800">
                  {transfert.entrepotDestination?.nom || '—'}
                </span>
                {transfert.entrepotDestination?.libelle_lieu && (
                  <p className="text-slate-500 mt-0.5">{transfert.entrepotDestination.libelle_lieu}</p>
                )}
              </div>

              <div>
                <span className="text-slate-500 block">Date et heure de réception</span>
                <span className="font-semibold text-slate-800 flex items-center gap-1.5 mt-0.5">
                  <Calendar size={13} className="text-slate-400" />
                  {formatDate(transfert.date_reception)}
                </span>
              </div>

              <div>
                <span className="text-slate-500 block">Coordonnées GPS relevées</span>
                <span className="font-mono text-slate-800 flex items-center gap-1.5 mt-0.5">
                  <MapPin size={13} className="text-emerald-500" />
                  {formatGps(transfert.latitude_reception, transfert.longitude_reception)}
                </span>
              </div>

              <div>
                <span className="text-slate-500 block">Preuves fournies</span>
                <span className="font-medium text-slate-700">
                  {transfert.photos_dechargement?.length || 0} photo(s) de déchargement
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Liste des équipements associés et statut de pointage ── */}
      {transfert.produits && transfert.produits.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800">
              Inventaire unitaire des équipements rattachés ({transfert.produits.length})
            </h3>
            <span className="text-xs text-slate-500">
              Vérification du pointage physique
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-600 uppercase font-semibold">
                <tr>
                  <th className="py-2.5 px-4">N° de série</th>
                  <th className="py-2.5 px-4">Modèle</th>
                  <th className="py-2.5 px-4">Lot</th>
                  <th className="py-2.5 px-4">Statut stock</th>
                  <th className="py-2.5 px-4 text-center">Pointage à l’arrivée</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transfert.produits.map((produit) => {
                  const estPointe =
                    produitsRecusIdsSet.has(produit.id) ||
                    (transfert.produits_recus_ids || []).includes(produit.numero_serie);

                  return (
                    <tr key={produit.id} className="hover:bg-slate-50/50">
                      <td className="py-2.5 px-4 font-mono font-bold text-slate-800">
                        {produit.numero_serie}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">{produit.modele}</td>
                      <td className="py-2.5 px-4 text-slate-500">
                        {produit.reference_lot || '—'}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {produit.statut_stock || 'en_transit'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        {estPointe ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[11px] font-bold">
                            <CheckCircle2 size={12} /> Pointé
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-600 px-2.5 py-0.5 text-[11px] font-medium">
                            Non scanné
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
