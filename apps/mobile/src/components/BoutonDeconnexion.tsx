import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useRouter, type Href } from 'expo-router';

import { useAuthStore } from '../store/auth.store';

interface BoutonDeconnexionProps {
  /** Rendu compact pour les en-têtes de navigation. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Bouton de déconnexion partagé par tous les écrans mobiles authentifiés.
 *
 * Après la fermeture de session locale, la navigation est forcée vers
 * l'écran de connexion : même si l'API est injoignable, l'utilisateur ne
 * reste jamais sur un écran protégé avec une session expirée.
 */
export function BoutonDeconnexion({
  compact = false,
  style,
}: BoutonDeconnexionProps) {
  const router = useRouter();
  const logout = useAuthStore((state) => state.logout);
  const [enCours, setEnCours] = useState(false);

  async function handleLogout() {
    if (enCours) return;
    setEnCours(true);
    try {
      await logout();
    } finally {
      router.replace('/LoginScreen' as Href);
      setEnCours(false);
    }
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Se déconnecter"
      disabled={enCours}
      onPress={() => void handleLogout()}
      style={({ pressed }) => [
        styles.bouton,
        compact && styles.boutonCompact,
        (pressed || enCours) && styles.presse,
        style,
      ]}
    >
      <Text style={[styles.texte, compact && styles.texteCompact]}>
        {enCours ? '…' : 'Déconnexion'}
      </Text>
    </Pressable>
  );
}

export default BoutonDeconnexion;

const styles = StyleSheet.create({
  bouton: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(220, 38, 38, 0.35)',
    backgroundColor: 'rgba(220, 38, 38, 0.10)',
    alignSelf: 'flex-start',
  },
  boutonCompact: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  presse: { opacity: 0.65 },
  texte: { color: '#dc2626', fontSize: 13, fontWeight: '700' },
  texteCompact: { fontSize: 12 },
});
