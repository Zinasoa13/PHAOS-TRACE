import { Stack } from 'expo-router';

export default function ProductsLayout() {
  return <Stack><Stack.Screen name="scan" options={{ title: 'Scanner un produit' }} /><Stack.Screen name="[id]" options={{ title: 'Fiche produit' }} /></Stack>;
}
