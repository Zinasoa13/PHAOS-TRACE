import { Stack } from 'expo-router';

export default function DistributionsLayout() {
  return (
    <Stack screenOptions={{ headerShown: true }}>
      <Stack.Screen name="new" options={{ title: 'Nouvelle distribution' }} />
    </Stack>
  );
}
