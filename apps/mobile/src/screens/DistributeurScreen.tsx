import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../store/auth.store';
import { getAgentTypeLabel } from '../services/auth.service';
import DistributionScreen from './DistributionScreen';

interface DistributeurScreenProps {
  route?: { params?: { productId?: string; numeroSerie?: string; modele?: string } };
  navigation?: {
    navigate: (route: 'ScannerQr', params?: { mode?: 'distribution' }) => void;
    goBack?: () => void;
  };
}

/**
 * Interface principale de l'Agent Terrain (PHAOS / Distributeur / Revendeur).
 * Intègre le formulaire de distribution produit dont la validation déclenche
 * automatiquement la mise à jour du statut du produit et de son QR code à « distribue ».
 */
export default function DistributeurScreen({ route, navigation }: DistributeurScreenProps = {}) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const [deconnexionEnCours, setDeconnexionEnCours] = useState(false);

  const agentLabel = getAgentTypeLabel(user?.agentType);
  const nomComplet = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.username || 'Agent terrain';

  async function handleLogout() {
    if (deconnexionEnCours) return;
    setDeconnexionEnCours(true);
    try {
      await logout();
      router.replace('/LoginScreen' as never);
    } finally {
      setDeconnexionEnCours(false);
    }
  }

  return (
    <View style={styles.wrapper}>
      <View style={styles.topBar}>
        <View style={styles.roleInfo}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{agentLabel.toUpperCase()} • DISTRIBUTION</Text>
          </View>
          <Text style={styles.userName}>{nomComplet}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => void handleLogout()}
          disabled={deconnexionEnCours}
          style={styles.logoutBtn}
        >
          <Text style={styles.logoutText}>{deconnexionEnCours ? '...' : 'Déconnexion'}</Text>
        </Pressable>
      </View>

      <View style={styles.content}>
        <DistributionScreen route={route} navigation={navigation} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: '#0f172a',
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  roleInfo: {
    flex: 1,
    gap: 4,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(249,115,22,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(249,115,22,0.45)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeText: {
    color: '#fb923c',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  userName: {
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: '600',
  },
  logoutBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: '#334155',
  },
  logoutText: {
    color: '#e2e8f0',
    fontSize: 12,
    fontWeight: '700',
  },
  content: {
    flex: 1,
  },
});
