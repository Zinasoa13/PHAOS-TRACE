import { Stack } from 'expo-router';

import { BoutonDeconnexion } from '../../src/components/BoutonDeconnexion';

export default function DistributionsLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerRight: () => <BoutonDeconnexion compact />,
      }}
    >
      <Stack.Screen name="new" options={{ title: 'Nouvelle distribution' }} />
    </Stack>
  );
}
