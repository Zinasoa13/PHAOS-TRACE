import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import {
  CommandeExpeditionDepartScreen,
  estAgentTerrainPhaos,
} from '../../src/screens/CommandeExpeditionDepartScreen';
import { useAuthStore } from '../../src/store/auth.store';

/**
 * Route Expo Router : /expeditions/depart (Tâche 2.4).
 * Protège l'accès aux seuls Agents terrain sous profil PHAOS (ou Superadmin).
 */
export default function ExpeditionsDepartRoute() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);

  if (!isAuthenticated) {
    return <Redirect href="/LoginScreen" />;
  }

  if (!estAgentTerrainPhaos(user)) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Accès refusé</Text>
        <Text style={styles.subtitle}>
          Ce flux est réservé à l'Agent terrain sous profil d'intervention PHAOS.
        </Text>
      </View>
    );
  }

  return <CommandeExpeditionDepartScreen />;
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 8 },
  title: { fontSize: 18, fontWeight: '700', color: '#991B1B' },
  subtitle: { fontSize: 14, color: '#475569', textAlign: 'center' },
});
