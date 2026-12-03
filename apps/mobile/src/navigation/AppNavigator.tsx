import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import LoginScreen from '../screens/LoginScreen';
import ResponsableEntrepriseLookupScreen from '../screens/ResponsableEntrepriseLookupScreen';
import ScannerQrScreen from '../screens/ScannerQrScreen';
import ProduitDetailScreen from '../screens/ProduitDetailScreen';
import DistributeurScreen from '../screens/DistributeurScreen';
import DistributionScreen from '../screens/DistributionScreen';
import { TransfertExpeditionScreen } from '../screens/TransfertExpeditionScreen';
import { TransfertReceptionScreen } from '../screens/TransfertReceptionScreen';
import InventaireNavigator from './InventaireNavigator';

export type UserRole =
  | 'RESPONSABLE_ENTREPRISE'
  | 'COMPANY_MANAGER'
  | 'AGENT_TERRAIN'
  | 'FIELD_AGENT'
  | 'DISTRIBUTEUR'
  | 'DISTRIBUTOR'
  | 'RESPONSABLE_STOCK'
  | 'RESPONSABLE_PRODUIT_STOCK'
  | 'INVENTAIRE'
  | 'SUPER_ADMIN'
  | 'SUPERADMIN';

export type AppNavigatorParamList = {
  Login: undefined;

  // Parcours Responsable Entreprise (lecture seule : scan QR / recherche série + fiche Dolibarr)
  ResponsableEntrepriseLookup: undefined;
  ScannerQr: { mode?: 'distribution' | 'lookup' } | undefined;
  ProduitDetail: { id?: string; numeroSerie?: string };

  // Parcours Agent Terrain / Distributeur (choix de canal : Distribution ou Transfert Expédition / Réception)
  CanalTerrain: undefined;
  Distributeur: undefined;
  Distribution: { productId?: string; numeroSerie?: string; modele?: string } | undefined;
  TransfertExpedition: { productId?: string; numeroSerie?: string; modele?: string } | undefined;
  TransfertReception: { productId?: string; numeroSerie?: string; modele?: string } | undefined;

  // Parcours Responsable Produit / Stock
  Inventaire: undefined;
};

const Stack = createNativeStackNavigator<AppNavigatorParamList>();

export function getInitialRouteForRole(role?: string | null): keyof AppNavigatorParamList {
  if (!role) return 'Login';

  switch (role.toUpperCase()) {
    case 'RESPONSABLE_ENTREPRISE':
    case 'COMPANY_MANAGER':
      return 'ResponsableEntrepriseLookup';

    case 'AGENT_TERRAIN':
    case 'FIELD_AGENT':
    case 'DISTRIBUTEUR':
    case 'DISTRIBUTOR':
      return 'CanalTerrain';

    case 'RESPONSABLE_STOCK':
    case 'RESPONSABLE_PRODUIT_STOCK':
    case 'INVENTAIRE':
    case 'SUPER_ADMIN':
    case 'SUPERADMIN':
      return 'Inventaire';

    default:
      return 'Login';
  }
}

interface AppNavigatorProps {
  /** Rôle courant si déjà authentifié ; null/undefined => affiche Login en premier */
  currentRole?: string | null;
  isLoadingSession?: boolean;
}

export default function AppNavigator({
  currentRole = null,
  isLoadingSession = false,
}: AppNavigatorProps) {
  const [initialRoute, setInitialRoute] = useState<keyof AppNavigatorParamList>('Login');

  useEffect(() => {
    setInitialRoute(getInitialRouteForRole(currentRole));
  }, [currentRole]);

  if (isLoadingSession) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <Stack.Navigator
      key={initialRoute}
      initialRouteName={initialRoute}
      screenOptions={{ headerShown: true }}
    >
      {/* 1. Connexion en premier */}
      <Stack.Screen
        name="Login"
        component={LoginScreen}
        options={{ title: 'Connexion', headerShown: false }}
      />

      {/* 2. Responsable Entreprise : scan & recherche + fiche produit Dolibarr */}
      <Stack.Screen
        name="ResponsableEntrepriseLookup"
        component={ResponsableEntrepriseLookupScreen}
        options={{ title: 'Recherche / Scan Produit' }}
      />
      <Stack.Screen
        name="ScannerQr"
        component={ScannerQrScreen}
        options={{ title: 'Scanner un produit' }}
      />
      <Stack.Screen
        name="ProduitDetail"
        component={ProduitDetailScreen}
        options={{ title: 'Fiche produit' }}
      />

      {/* 3. Agent Terrain / Distributeur : choix de canal (Distribution, Transfert Expédition / Réception) */}
      <Stack.Screen
        name="CanalTerrain"
        component={DistributeurScreen}
        options={{ title: 'Espace Terrain — Choix du canal' }}
      />
      <Stack.Screen
        name="Distributeur"
        component={DistributeurScreen}
        options={{ title: 'Interface Distributeur' }}
      />
      <Stack.Screen
        name="Distribution"
        component={DistributionScreen}
        options={{ title: 'Nouvelle distribution' }}
      />
      <Stack.Screen
        name="TransfertExpedition"
        component={TransfertExpeditionScreen}
        options={{ title: 'Transfert — Expédition' }}
      />
      <Stack.Screen
        name="TransfertReception"
        component={TransfertReceptionScreen}
        options={{ title: 'Transfert — Réception' }}
      />

      {/* 4. Responsable Produit / Stock : inventaire */}
      <Stack.Screen
        name="Inventaire"
        component={InventaireNavigator}
        options={{ title: 'Inventaire Stock', headerShown: false }}
      />
    </Stack.Navigator>
  );
}