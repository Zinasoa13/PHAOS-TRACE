import { Stack } from 'expo-router';

export default function SavLayout() {
  return (
    <Stack screenOptions={{ headerShown: true }}>
      <Stack.Screen name="retour" options={{ title: 'Retour produit SAV' }} />
      <Stack.Screen name="rebut" options={{ title: 'Mise au rebut SAV' }} />
    </Stack>
  );
}
