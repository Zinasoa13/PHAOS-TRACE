import React, { useState } from 'react';
import Modal from '../ui/Modal';

export interface PiecePreuveItem {
  id: string;
  url_fichier: string;
  type_mime?: string;
  date_capture?: string;
  type_source?: string;
}

interface VisionneusePreuvesModalProps {
  ouvert: boolean;
  preuves: PiecePreuveItem[];
  indexInitial?: number;
  onFermer: () => void;
}

export const VisionneusePreuvesModal: React.FC<VisionneusePreuvesModalProps> = ({
  ouvert,
  preuves,
  indexInitial = 0,
  onFermer,
}) => {
  const [indexActuel, setIndexActuel] = useState<number>(indexInitial);
  const [zoom, setZoom] = useState<number>(1);

  if (!ouvert || preuves.length === 0) {
    return null;
  }

  const indexSecurise = Math.min(Math.max(indexActuel, 0), preuves.length - 1);
  const preuveCourante = preuves[indexSecurise];

  const precedent = () => {
    setZoom(1);
    setIndexActuel((prev) => (prev > 0 ? prev - 1 : preuves.length - 1));
  };

  const suivant = () => {
    setZoom(1);
    setIndexActuel((prev) => (prev < preuves.length - 1 ? prev + 1 : 0));
  };

  return (
    <Modal title="Visionneuse haute définition des pièces de preuve" onClose={onFermer} size="fullscreen" showClose={false} className="proof-modal">
      <div className="flex h-full flex-col bg-slate-950/95 text-white">
      {/* Barre supérieure */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-5 py-3">
        <div>
          <p className="text-sm font-bold">
            Pièce de preuve {indexSecurise + 1} / {preuves.length}
          </p>
          <p className="text-xs text-slate-400">
            {preuveCourante.type_mime || 'image/jpeg'}
            {preuveCourante.date_capture
              ? ` • Capturé le ${new Date(preuveCourante.date_capture).toLocaleString('fr-FR')}`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
            className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold hover:bg-slate-700"
          >
            Zoom -
          </button>
          <span className="min-w-12 text-center font-mono text-xs text-slate-300">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(1))))}
            className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold hover:bg-slate-700"
          >
            Zoom +
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold hover:bg-slate-700"
          >
            Réinitialiser
          </button>
          <a
            href={preuveCourante.url_fichier}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Ouvrir HD
          </a>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              onFermer();
            }}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
          >
            Fermer
          </button>
        </div>
      </div>

      {/* Zone d'affichage HD */}
      <div className="relative flex flex-1 items-center justify-center overflow-auto p-6">
        {preuves.length > 1 && (
          <button
            type="button"
            onClick={precedent}
            aria-label="Photo précédente"
            className="absolute left-4 z-10 rounded-full bg-slate-800/90 px-3.5 py-2 text-sm font-bold hover:bg-slate-700"
          >
            ‹
          </button>
        )}

        <img
          src={preuveCourante.url_fichier}
          alt={`Preuve d'inventaire ${indexSecurise + 1}`}
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'center center',
          }}
          className="max-h-full max-w-full rounded-lg object-contain transition-transform duration-150 select-none"
        />

        {preuves.length > 1 && (
          <button
            type="button"
            onClick={suivant}
            aria-label="Photo suivante"
            className="absolute right-4 z-10 rounded-full bg-slate-800/90 px-3.5 py-2 text-sm font-bold hover:bg-slate-700"
          >
            ›
          </button>
        )}
      </div>

      {/* Barre inférieure de miniatures */}
      <div className="flex items-center justify-center gap-2 overflow-x-auto border-t border-slate-800 bg-slate-900 px-5 py-3">
        {preuves.map((p, idx) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              setZoom(1);
              setIndexActuel(idx);
            }}
            className={`h-14 w-14 overflow-hidden rounded border-2 transition ${
              idx === indexSecurise
                ? 'border-emerald-400 scale-105'
                : 'border-slate-700 opacity-65 hover:opacity-100'
            }`}
          >
            <img
              src={p.url_fichier}
              alt={`Miniature ${idx + 1}`}
              className="h-full w-full object-cover"
            />
          </button>
        ))}
      </div>
      </div>
    </Modal>
  );
};
