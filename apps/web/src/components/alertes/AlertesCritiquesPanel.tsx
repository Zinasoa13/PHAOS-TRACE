/**
 * Composant AlertesCritiquesPanel (Tâches 4.2 & 4.3).
 *
 * Affiche les alertes rouges (DOUBLON_QR / gravité grave) en temps réel
 * pour le Superadmin avec le numéro de série, la description, l'horodatage
 * et les actions de résolution, dont la régénération unitaire de QR code sain.
 */

import React, { useState } from 'react';

import { useAlertesRealtime } from '../../hooks/useAlertesRealtime';

import { alertesApi } from '../../services/alertes.api';
import type { AlerteAnomalie } from '../../services/alertes.api';

interface AlertesCritiquesPanelProps {
  onVoirProduit?: (numeroSerie: string) => void;
  onRegenerer?: (produitId: string) => void;
}

export const AlertesCritiquesPanel: React.FC<AlertesCritiquesPanelProps> = ({
  onVoirProduit,
  onRegenerer,
}) => {
  const {
    alertesRouges,
    connecte,
    chargement,
    changerStatut,
    recharger,
  } = useAlertesRealtime();

  const [enCoursRegeneration, setEnCoursRegeneration] =
    useState<string | null>(null);

  const [notification, setNotification] = useState<string | null>(null);

  /**
   * Tâche 4.3 — Déclenche la régénération unitaire
   * d'un QR code sain pour le produit ciblé.
   */
  const handleRegenerer = async (alerte: AlerteAnomalie) => {
    const cibleId = alerte.produit_id || alerte.code_qr_id || alerte.id;

    try {
      setEnCoursRegeneration(alerte.id);
      setNotification(null);

      const res = await alertesApi.regenererQrCode(
        cibleId,
        alerte.produit_id,
      );

      setNotification(
        `Nouveau QR Code "${res?.nouveauCodeQr?.code || 'généré'}" assigné avec succès au produit ${
          alerte.numero_serie || ''
        } (statut initial : non-attribué).`,
      );

      if (onRegenerer && alerte.produit_id) {
        onRegenerer(alerte.produit_id);
      }

      // Actualise le flux d'alertes en temps réel
      await recharger();
    } catch (err: any) {
      console.error('Erreur régénération QR code:', err);

      alert(
        `Échec de la régénération du QR code: ${err.message}`,
      );
    } finally {
      setEnCoursRegeneration(null);
    }
  };

  /**
   * Formate la date de détection d'une alerte.
   */
  const formaterDate = (dateIso: string): string => {
    try {
      return new Date(dateIso).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return dateIso;
    }
  };

  /**
   * Affichage pendant le chargement.
   */
  if (chargement) {
    return (
      <div className="p-4 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-500 animate-pulse">
        Chargement du registre d'alertes temps réel...
      </div>
    );
  }

  return (
    <div className="w-full space-y-4">
      {/* Bannière de notification temporaire suite à régénération */}
      {notification && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-lg text-emerald-800 text-xs flex items-center justify-between shadow-sm animate-fadeIn">
          <div className="flex items-center space-x-2">
            <span>✓</span>
            <span className="font-medium">{notification}</span>
          </div>

          <button
            onClick={() => setNotification(null)}
            className="text-emerald-600 hover:text-emerald-900 font-bold ml-2 text-sm"
          >
            ×
          </button>
        </div>
      )}

      {/* En-tête du panneau avec indicateur de statut temps réel */}
      <div className="flex items-center justify-between p-3 bg-red-50 border border-red-200 rounded-lg">
        <div className="flex items-center space-x-3">
          <span className="relative flex h-3 w-3">
            {alertesRouges.length > 0 && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
            )}

            <span
              className={`relative inline-flex rounded-full h-3 w-3 ${
                alertesRouges.length > 0
                  ? 'bg-red-600'
                  : 'bg-emerald-500'
              }`}
            ></span>
          </span>

          <div>
            <h3 className="text-sm font-semibold text-red-900">
              Alertes Critiques Temps Réel (DOUBLON_QR)
            </h3>

            <p className="text-xs text-red-700">
              {alertesRouges.length > 0
                ? `${alertesRouges.length} incident(s) critique(s) non résolu(s).`
                : 'Aucune anomalie critique en cours. Système intègre.'}
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <span
            className={`text-xs px-2 py-0.5 rounded-full font-medium ${
              connecte
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-yellow-100 text-yellow-800'
            }`}
          >
            {connecte ? '● WebSocket Connecté' : '○ Déconnecté'}
          </span>
        </div>
      </div>

      {/* Liste des cartes d'alertes rouges */}
      {alertesRouges.length === 0 ? (
        <div className="p-6 bg-white border border-gray-200 rounded-lg text-center text-sm text-gray-500">
          ✓ Aucune alerte rouge détectée. Tous les QR codes activés sont
          certifiés uniques.
        </div>
      ) : (
        <div className="space-y-3">
          {alertesRouges.map((alerte) => (
            <div
              key={alerte.id}
              className="p-4 bg-white border-l-4 border-l-red-600 border border-red-100 rounded-r-lg shadow-sm space-y-3"
            >
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    <span className="px-2 py-0.5 text-xs font-bold rounded bg-red-600 text-white uppercase tracking-wider">
                      {alerte.type_anomalie}
                    </span>

                    <span className="px-2 py-0.5 text-xs font-semibold rounded bg-red-100 text-red-800 uppercase">
                      Gravité : {alerte.gravite}
                    </span>

                    <span
                      className={`px-2 py-0.5 text-xs font-medium rounded ${
                        alerte.statut === 'ouverte'
                          ? 'bg-orange-100 text-orange-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      Statut : {alerte.statut}
                    </span>
                  </div>

                  {alerte.numero_serie && (
                    <div className="text-sm font-semibold text-gray-900 pt-1">
                      Numéro de série impacté :{' '}
                      <span className="font-mono text-red-700 bg-red-50 px-1.5 py-0.5 rounded border border-red-200">
                        {alerte.numero_serie}
                      </span>
                    </div>
                  )}

                  <p className="text-sm text-gray-700">
                    {alerte.description}
                  </p>
                </div>

                <div className="text-right text-xs text-gray-500 whitespace-nowrap pl-4">
                  <div>Détecté le :</div>

                  <div className="font-medium text-gray-700">
                    {formaterDate(alerte.date_detection)}
                  </div>
                </div>
              </div>

              {/* Barre d'actions Superadmin */}
              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-gray-100">
                {alerte.numero_serie && onVoirProduit && (
                  <button
                    onClick={() => onVoirProduit(alerte.numero_serie!)}
                    className="px-3 py-1.5 text-xs font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded transition"
                  >
                    Voir produit
                  </button>
                )}

                {/* Bouton Régénération unitaire (Tâche 4.3) */}
                <button
                  disabled={enCoursRegeneration === alerte.id}
                  onClick={() => handleRegenerer(alerte)}
                  title="Générer un nouveau QR code sain pour ce produit et révoquer l'ancien"
                  className={`px-3 py-1.5 text-xs font-semibold rounded transition flex items-center space-x-1.5 shadow-sm ${
                    enCoursRegeneration === alerte.id
                      ? 'bg-red-200 text-red-400 cursor-wait'
                      : 'bg-red-600 hover:bg-red-700 text-white'
                  }`}
                >
                  {enCoursRegeneration === alerte.id ? (
                    <>
                      <span className="animate-spin text-xs">⟳</span>
                      <span>Régénération...</span>
                    </>
                  ) : (
                    <>
                      <span>⟳</span>
                      <span>Régénérer le QR code</span>
                    </>
                  )}
                </button>

                {alerte.statut === 'ouverte' && (
                  <button
                    onClick={() =>
                      changerStatut(alerte.id, 'en_cours')
                    }
                    className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded transition"
                  >
                    Prendre en charge
                  </button>
                )}

                <button
                  onClick={() =>
                    changerStatut(alerte.id, 'resolue')
                  }
                  className="px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded transition"
                >
                  Marquer résolue
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};