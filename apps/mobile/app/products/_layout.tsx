import { Stack } from 'expo-router';

import { BoutonDeconnexion } from '../../src/components/BoutonDeconnexion';

export default function ProductsLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerRight: () => <BoutonDeconnexion compact />,
      }}
    >
      <Stack.Screen name="scan" options={{ title: 'Scanner un produit' }} />
      <Stack.Screen name="[id]" options={{ title: 'Fiche produit' }} />
    </Stack>
  );
}
