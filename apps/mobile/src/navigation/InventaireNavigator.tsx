import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ReceptionInventaireScreen } from '../screens/ReceptionInventaireScreen';
import { useAuthStore } from '../store/auth.store';

export type InventaireStackParamList = {
  ReceptionInventaire: undefined;
};

const Stack = createNativeStackNavigator<InventaireStackParamList>();

const ROLES_RESPONSABLE_STOCK = [
  'STOCK_MANAGER',
  'RESPONSABLE_STOCK',
  'GESTIONNAIRE_STOCK',
  'FIELD_AGENT',
  'AGENT_TERRAIN',
  'COMPANY_MANAGER',
  'RESPONSABLE_ENTREPRISE',
  'SUPER_ADMIN',
  'SUPERADMIN',
];

const AccesRefuseView: React.FC = () => (
  <View style={styles.deniedContainer}>
    <Text style={styles.deniedTitle}>Accès restreint</Text>
    <Text style={styles.deniedMessage}>
      La réception d’inventaire est réservée aux profils habilités (Responsable Stock, Agent Terrain, Superadmin).
    </Text>
  </View>
);

export const InventaireNavigator: React.FC = () => {
  const role = useAuthStore((state) => state.role);
  const normalise = (role || '').toUpperCase();
  // Autoriser si rôle correspondant ou en mode développement non authentifié
  const estAutorise = !role || ROLES_RESPONSABLE_STOCK.includes(normalise);

  if (!estAutorise) {
    return <AccesRefuseView />;
  }

  return (
    <Stack.Navigator
      initialRouteName="ReceptionInventaire"
      screenOptions={{
        headerStyle: { backgroundColor: '#0f172a' },
        headerTintColor: '#ffffff',
        headerTitleStyle: { fontWeight: '700' },
      }}
    >
      <Stack.Screen
        name="ReceptionInventaire"
        component={ReceptionInventaireScreen}
        options={{ title: 'Réception d’inventaire' }}
      />
    </Stack.Navigator>
  );
};

const styles = StyleSheet.create({
  deniedContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#f8fafc',
  },
  deniedTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#991b1b',
    marginBottom: 8,
  },
  deniedMessage: {
    fontSize: 14,
    color: '#475569',
    textAlign: 'center',
  },
});
