import { Stack } from 'expo-router';

export default function TransfersLayout() {
  return (
    <Stack screenOptions={{ headerShown: true }}>
      <Stack.Screen name="ship" options={{ title: 'Transfert — Expédition' }} />
      <Stack.Screen name="receive" options={{ title: 'Transfert — Réception' }} />
    </Stack>
  );
}
