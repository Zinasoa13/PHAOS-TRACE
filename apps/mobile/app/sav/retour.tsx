import { Redirect } from 'expo-router';
import RetourProduitScreen from '../../src/screens/sav/RetourProduitScreen';
import { useAuthStore } from '../../src/store/auth.store';

export default function SavRetourRoute() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (!isAuthenticated) return <Redirect href="/LoginScreen" />;
  return <RetourProduitScreen />;
}
