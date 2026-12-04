import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ReceptionInventaireScreen } from './ReceptionInventaireScreen';
import { useAuthStore } from '../store/auth.store';

/**
 * Espace inventaire pour les responsables stock / produit.
 * Enveloppe l'écran de réception d'inventaire avec l'identité et la déconnexion.
 */
export function InventaireScreen() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);

  const nomComplet =
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
    user?.username ||
    'Responsable stock';

  async function handleLogout() {
    await logout();
    router.replace('/LoginScreen' as Href);
  }

  return (
    <View style={styles.wrapper}>
      <View style={styles.topBar}>
        <View style={styles.roleInfo}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>RESPONSABLE PRODUIT / STOCK • INVENTAIRE</Text>
          </View>
          <Text style={styles.userName}>{nomComplet}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => void handleLogout()}
          style={styles.logoutBtn}
        >
          <Text style={styles.logoutText}>Déconnexion</Text>
        </Pressable>
      </View>

      <View style={styles.content}>
        <ReceptionInventaireScreen />
      </View>
    </View>
  );
}

export default InventaireScreen;

const styles = StyleSheet.create({
  wrapper: { flex: 1, backgroundColor: '#f1f5f9' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 52,
    paddingBottom: 12,
    backgroundColor: '#0f172a',
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
    gap: 8,
  },
  roleInfo: { flex: 1, gap: 4 },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(34,197,94,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.45)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeText: { color: '#86efac', fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  userName: { color: '#f8fafc', fontSize: 14, fontWeight: '600' },
  logoutBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: '#334155',
  },
  logoutText: { color: '#e2e8f0', fontSize: 12, fontWeight: '700' },
  content: { flex: 1 },
});
