import { Redirect } from 'expo-router';

import { InventaireScreen } from '../src/screens/InventaireScreen';
import { useAuthStore } from '../src/store/auth.store';

export default function InventaireRoute() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  if (!isAuthenticated) {
    return <Redirect href="/LoginScreen" />;
  }

  return <InventaireScreen />;
}
