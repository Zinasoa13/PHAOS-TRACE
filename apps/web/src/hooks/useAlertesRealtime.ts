/**
 * Hook React pour la réception temps réel des alertes via WebSocket (Socket.IO).
 * Tâche 4.2 — PHAOS TRACE
 */
import { useEffect, useState, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuthStore } from '../store/auth.store';
import {
  AlerteAnomalie,
  alertesApi,
  StatutAlerte,
} from '../services/alertes.api';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export function useAlertesRealtime() {
  const [alertes, setAlertes] = useState<AlerteAnomalie[]>([]);
  const [chargement, setChargement] = useState(true);
  const [connecte, setConnecte] = useState(false);
  const [derniereAlerte, setDerniereAlerte] = useState<AlerteAnomalie | null>(null);
  const socketRef = useRef<Socket | null>(null);

  const token = useAuthStore((state) => state.accessToken);

  // 1. Chargement initial de l'historique des alertes
  const chargerHistorique = useCallback(async () => {
    try {
      setChargement(true);
      const data = await alertesApi.obtenirAlertes();
      setAlertes(data);
    } catch (err) {
      console.error('[useAlertesRealtime] Erreur chargement alertes:', err);
    } finally {
      setChargement(false);
    }
  }, []);

  // 2. Connexion WebSocket
  useEffect(() => {
    chargerHistorique();

    const socketUrl = `${API_BASE}/alertes`;
    const socket = io(socketUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      setConnecte(true);
    });

    socket.on('disconnect', () => {
      setConnecte(false);
    });

    // Écoute de l'événement critique émis par le backend (ex: DOUBLON_QR rouge)
    socket.on('alerte_critique', (nouvelleAlerte: AlerteAnomalie) => {
      setDerniereAlerte(nouvelleAlerte);
      setAlertes((prev) => [
        nouvelleAlerte,
        ...prev.filter((a) => a.id !== nouvelleAlerte.id),
      ]);
    });

    // Écoute des mises à jour de statut
    socket.on('alerte_mise_a_jour', (alerteModifiee: AlerteAnomalie) => {
      setAlertes((prev) =>
        prev.map((a) => (a.id === alerteModifiee.id ? alerteModifiee : a)),
      );
    });

    return () => {
      socket.disconnect();
    };
  }, [token, chargerHistorique]);

  // 3. Actions
  const changerStatut = useCallback(
    async (id: string, statut: StatutAlerte) => {
      try {
        const alerteModifiee = await alertesApi.changerStatut(id, statut);
        setAlertes((prev) =>
          prev.map((a) => (a.id === id ? alerteModifiee : a)),
        );
      } catch (err) {
        console.error('[useAlertesRealtime] Erreur changement statut:', err);
        throw err;
      }
    },
    [],
  );

  const alertesRouges = alertes.filter(
    (a) => a.couleur === 'rouge' && a.statut !== 'resolue',
  );

  return {
    alertes,
    alertesRouges,
    derniereAlerte,
    chargement,
    connecte,
    recharger: chargerHistorique,
    changerStatut,
  };
}
