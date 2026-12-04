import { Stack } from 'expo-router';

export default function ExpeditionsLayout() {
  return (
    <Stack screenOptions={{ headerShown: true }}>
      <Stack.Screen name="depart" options={{ title: 'Départ d’expédition' }} />
      <Stack.Screen name="livraison" options={{ title: 'Livraison' }} />
    </Stack>
  );
}
