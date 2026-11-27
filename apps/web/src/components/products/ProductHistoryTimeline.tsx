import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Package,
  QrCode,
  Truck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  VisionneusePreuvesModal,
  type PiecePreuveItem,
} from '../inventaire/VisionneusePreuvesModal';
import type { ProductHistoryEvent } from '../../services/produits.api';

interface ProductHistoryTimelineProps {
  evenements: ProductHistoryEvent[];
  chargement?: boolean;
  erreur?: string;
}

const icones: Record<string, LucideIcon> = {
  creation_produit: Package,
  importation: Package,
  generation_qr: QrCode,
  activation_qr: QrCode,
  controle_inventaire: ClipboardCheck,
  anomalie_inventaire: AlertTriangle,
  resolution_anomalie: CheckCircle2,
  transfert: Truck,
  distribution: Package,
};

function estAnomalie(evenement: ProductHistoryEvent) {
  return evenement.nature_evenement === 'anomalie_inventaire';
}

export default function ProductHistoryTimeline({
  evenements,
  chargement = false,
  erreur = '',
}: ProductHistoryTimelineProps) {
  const [preuvesActuelles, setPreuvesActuelles] = useState<PiecePreuveItem[]>([]);
  const [visionneuseOuverte, setVisionneuseOuverte] = useState(false);

  if (chargement) return <p className="py-4 text-sm text-slate-500">Chargement de l’historique…</p>;
  if (erreur) return <p role="alert" className="py-4 text-sm text-rose-700">{erreur}</p>;
  if (evenements.length === 0) return <p className="py-4 text-sm text-slate-500">Aucun événement de traçabilité enregistré.</p>;

  return <>
    <ol className="relative ml-4 border-l-2 border-slate-200">
      {evenements.map((evenement) => {
        const Icone = icones[evenement.nature_evenement] ?? ClipboardCheck;
        const anomalie = estAnomalie(evenement);
        const resolution = evenement.nature_evenement === 'resolution_anomalie';
        return <li key={evenement.id} className="relative pb-7 pl-8 last:pb-0">
          <span className={`absolute -left-[17px] top-0 flex h-8 w-8 items-center justify-center rounded-full border-2 bg-white ${anomalie ? 'border-rose-500 text-rose-600' : resolution ? 'border-emerald-500 text-emerald-600' : 'border-blue-500 text-blue-700'}`}>
            <Icone size={16} aria-hidden="true" />
          </span>
          <article className={`rounded-xl border p-4 ${anomalie ? 'border-rose-300 bg-rose-50' : resolution ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h3 className="font-semibold">{evenement.libelle}</h3>
              {evenement.statut_resultant && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${anomalie ? 'bg-rose-200 text-rose-900' : resolution ? 'bg-emerald-200 text-emerald-900' : 'bg-slate-100 text-slate-700'}`}>
                {evenement.statut_resultant}
              </span>}
            </div>
            <time className="mt-1 block text-sm text-slate-600" dateTime={evenement.horodatage}>
              {new Date(evenement.horodatage).toLocaleString('fr-FR')}
            </time>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div><dt className="text-slate-500">Acteur</dt><dd>{evenement.acteur_responsable || 'Non renseigné'}</dd></div>
              <div><dt className="text-slate-500">Localisation</dt><dd>{evenement.localisation || 'Non renseignée'}</dd></div>
            </dl>
            {evenement.description && <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{evenement.description}</p>}
            {evenement.preuves.length > 0 && <button type="button"
              className="mt-3 rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white hover:bg-blue-800"
              onClick={() => { setPreuvesActuelles(evenement.preuves); setVisionneuseOuverte(true); }}>
              Consulter les pièces de preuve ({evenement.preuves.length})
            </button>}
          </article>
        </li>;
      })}
    </ol>
    <VisionneusePreuvesModal
      ouvert={visionneuseOuverte}
      preuves={preuvesActuelles}
      onFermer={() => setVisionneuseOuverte(false)}
    />
  </>;
}
