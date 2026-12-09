import { Redirect } from 'expo-router';
import RebutProduitScreen from '../../src/screens/sav/RebutProduitScreen';
import { useAuthStore } from '../../src/store/auth.store';

export default function SavRebutRoute() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (!isAuthenticated) return <Redirect href="/LoginScreen" />;
  return <RebutProduitScreen />;
}
