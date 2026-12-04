import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { authenticatedFetch } from '../services/api-client';
import { useAuthStore } from '../store/auth.store';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://192.168.42.41:3000';

const CLIENT_ROLES = new Set([
  'COMPANY_MANAGER',
  'RESPONSABLE_ENTREPRISE',
  'DONOR',
  'BAILLEUR',
  'MINISTRY',
  'MINISTERE',
]);

interface MonAbonnementResponse {
  est_soumis_abonnement: boolean;
  est_actif: boolean;
  statut: string;
  pourcentage_restant: number;
  jours_restants: number;
  date_expiration: string | null;
}

function formatDateFr(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/**
 * Tâche 1.6 — En-tête d'état d'abonnement Mobile.
 * Affiche l'état actif de l'abonnement (cycle 30j, % restant, échéance)
 * et reflète immédiatement l'état bloqué en cas d'expiration.
 */
export const SubscriptionStatusHeader: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.role);
  const subscriptionBlocked = useAuthStore((s) => s.subscriptionBlocked);
  const subscriptionBlockedMessage = useAuthStore(
    (s) => s.subscriptionBlockedMessage,
  );
  const setSubscriptionBlocked = useAuthStore((s) => s.setSubscriptionBlocked);

  const [status, setStatus] = useState<MonAbonnementResponse | null>(null);

  const upperRole = (role || '').toUpperCase();
  const isClientRole = CLIENT_ROLES.has(upperRole);

  useEffect(() => {
    if (!isAuthenticated || !isClientRole) {
      setStatus(null);
      return;
    }

    let actif = true;
    authenticatedFetch(`${API_BASE}/api/v1/abonnements/me`, { method: 'GET' })
      .then(async (res) => {
        if (!res.ok) return;
        const json = await res.json().catch(() => null);
        const data = (json?.data ?? json) as MonAbonnementResponse | null;
        if (!actif || !data) return;
        setStatus(data);
        if (data.est_soumis_abonnement && !data.est_actif) {
          setSubscriptionBlocked(
            "Votre abonnement d'un mois est expiré ou inactif. Veuillez contacter le Superadmin.",
          );
        }
      })
      .catch(() => {
        // Ignore hors-ligne ponctuel
      });

    return () => {
      actif = false;
    };
  }, [isAuthenticated, isClientRole, subscriptionBlocked, setSubscriptionBlocked]);

  if (!isAuthenticated || !isClientRole) {
    return null;
  }

  const isLocked =
    subscriptionBlocked ||
    (status !== null && status.est_soumis_abonnement && !status.est_actif);

  if (isLocked) {
    return (
      <View accessibilityRole="alert" style={styles.blockedBox}>
        <View style={styles.rowBetween}>
          <Text style={styles.blockedTitle}>Abonnement expiré / bloqué</Text>
          <Text style={styles.blockedCode}>SUBSCRIPTION_EXPIRED</Text>
        </View>
        <Text style={styles.blockedText} numberOfLines={2}>
          {subscriptionBlockedMessage ||
            "L'accès au scan et à la recherche est verrouillé."}
        </Text>
      </View>
    );
  }

  if (!status) {
    return null;
  }

  const pct = Math.max(
    0,
    Math.min(100, Math.round(status.pourcentage_restant * 10) / 10),
  );

  return (
    <View style={styles.activeBox}>
      <View style={styles.rowBetween}>
        <Text style={styles.activeTitle}>Abonnement Actif · 30 jours</Text>
        <Text style={styles.activeBadge}>{pct}% restant</Text>
      </View>
      <Text style={styles.activeSubtitle}>
        {status.jours_restants} jour(s) restant(s)
        {status.date_expiration
          ? ` · Échéance : ${formatDateFr(status.date_expiration)}`
          : ''}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  activeBox: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 3,
  },
  blockedBox: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 3,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  activeTitle: {
    color: '#065F46',
    fontSize: 12,
    fontWeight: '700',
  },
  activeBadge: {
    backgroundColor: '#D1FAE5',
    color: '#065F46',
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  activeSubtitle: {
    color: '#047857',
    fontSize: 11,
  },
  blockedTitle: {
    color: '#991B1B',
    fontSize: 12,
    fontWeight: '700',
  },
  blockedCode: {
    backgroundColor: '#DC2626',
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  blockedText: {
    color: '#7F1D1D',
    fontSize: 11,
  },
});

export default SubscriptionStatusHeader;
