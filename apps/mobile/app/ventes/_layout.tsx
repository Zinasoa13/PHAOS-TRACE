import { Stack } from 'expo-router';

export default function VentesLayout() {
  return (
    <Stack screenOptions={{ headerShown: true }}>
      <Stack.Screen name="revendeur" options={{ title: 'Vente à revendeur' }} />
      <Stack.Screen name="menage-agent" options={{ title: 'Vente à un ménage' }} />
      <Stack.Screen
        name="client-final"
        options={{ title: 'Enregistrer une vente', headerShown: false }}
      />
    </Stack>
  );
}
