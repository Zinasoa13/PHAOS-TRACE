/**
 * Composant BlocageActionQR (Tâche 4.2).
 *
 * Verrouille visuellement et fonctionnellement les actions opérationnelles
 * (distribution, transfert, cession) sur un produit dont le code QR est bloqué
 * suite à la détection d'un doublon ou d'une anomalie critique.
 */
import React from 'react';

interface BlocageActionQRProps {
  /** Indique si le code QR rattaché au produit est au statut 'bloque' */
  estBloque: boolean;

  /** Motif ou détail de l'incident de blocage */
  motifBlocage?: string;

  /** Callback d'action de distribution (désactivé si bloqué) */
  onDistribuer?: () => void;

  /** Callback d'action de transfert (désactivé si bloqué) */
  onTransferer?: () => void;

  /** Éléments enfants personnalisés à encadrer / verrouiller */
  children?: React.ReactNode;
}

export const BlocageActionQR: React.FC<BlocageActionQRProps> = ({
  estBloque,
  motifBlocage,
  onDistribuer,
  onTransferer,
  children,
}) => {
  if (estBloque) {
    return (
      <div className="w-full space-y-3">
        {/* Bandeau d'alerte rouge de blocage de sécurité */}
        <div className="p-3 bg-red-50 border border-red-300 rounded-lg flex items-start space-x-3">
          <span className="text-xl leading-none">🔒</span>
          <div className="space-y-1">
            <h4 className="text-xs font-bold text-red-900 uppercase tracking-wide">
              Mouvements Verrouillés — QR Code Bloqué
            </h4>
            <p className="text-xs text-red-700">
              {motifBlocage ||
                'Ce produit est associé à un QR code bloqué suite à une détection de doublon ou anomalie critique. Toute opération de distribution, expédition ou transfert est formellement interdite.'}
            </p>
          </div>
        </div>

        {/* Boutons d'action désactivés avec signalétique de verrouillage */}
        <div className="flex items-center space-x-2">
          {onDistribuer && (
            <button
              disabled
              title="Distribution impossible : QR code bloqué"
              className="px-4 py-2 bg-gray-200 text-gray-400 text-sm font-semibold rounded-lg cursor-not-allowed flex items-center space-x-1.5 shadow-none"
            >
              <span>🔒</span>
              <span>Distribuer</span>
            </button>
          )}

          {onTransferer && (
            <button
              disabled
              title="Transfert impossible : QR code bloqué"
              className="px-4 py-2 bg-gray-200 text-gray-400 text-sm font-semibold rounded-lg cursor-not-allowed flex items-center space-x-1.5 shadow-none"
            >
              <span>🔒</span>
              <span>Transférer</span>
            </button>
          )}
        </div>

        {children && (
          <div className="opacity-50 pointer-events-none select-none">
            {children}
          </div>
        )}
      </div>
    );
  }

  // Si non bloqué : affichage normal des actions
  return (
    <div className="flex items-center space-x-2">
      {onDistribuer && (
        <button
          onClick={onDistribuer}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg transition shadow-sm"
        >
          Distribuer
        </button>
      )}

      {onTransferer && (
        <button
          onClick={onTransferer}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition shadow-sm"
        >
          Transférer
        </button>
      )}

      {children}
    </div>
  );
};
