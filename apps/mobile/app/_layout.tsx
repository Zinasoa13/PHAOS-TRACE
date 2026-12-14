import { useFonts } from 'expo-font';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useRouter,
  useSegments,
  type Href,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import 'react-native-reanimated';

import { useColorScheme } from '@/components/useColorScheme';
import { useAuthStore } from '../src/store/auth.store';
import { getRoleInitialRoute, RoleRoutes } from '../src/navigation/roleRoutes';
import { demarrerSynchronisationDistributions } from '../src/services/distribution-sync.service';
import { SplashAnimee } from '../src/components/SplashAnimee';

export {
  ErrorBoundary,
} from 'expo-router';

void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 300, fade: true });

type NavigationThemeProp = NonNullable<
  Parameters<typeof ThemeProvider>[0]['value']
>;

function buildNavigationTheme(isDark: boolean): NavigationThemeProp {
  const source = isDark ? DarkTheme : DefaultTheme;
  return {
    dark: Boolean(source.dark),
    colors: {
      primary: (source.colors.primary as unknown as string) ?? (isDark ? '#0A84FF' : '#007AFF'),
      background: (source.colors.background as unknown as string) ?? (isDark ? '#000000' : '#FFFFFF'),
      card: (source.colors.card as unknown as string) ?? (isDark ? '#121212' : '#FFFFFF'),
      text: (source.colors.text as unknown as string) ?? (isDark ? '#FFFFFF' : '#111827'),
      border: (source.colors.border as unknown as string) ?? (isDark ? '#27272A' : '#E5E7EB'),
      notification:
        (source.colors.notification as unknown as string) ?? (isDark ? '#0A84FF' : '#007AFF'),
    },
    fonts: source.fonts as NavigationThemeProp['fonts'],
  };
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });
  const [authChecked, setAuthChecked] = useState(false);
  const [splashTermine, setSplashTermine] = useState(false);
  // Le splash natif cède la place à l'écran d'ouverture animé dès son affichage.
  const masquerSplashNatif = useCallback(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);
  const terminerSplash = useCallback(() => setSplashTermine(true), []);

  const checkAuth = useAuthStore((state) => state.checkAuth);

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    let actif = true;
    async function prepare() {
      try {
        await checkAuth();
      } finally {
        if (!actif) return;
        setAuthChecked(true);
      }
    }
    if (loaded) {
      void prepare();
    }
    return () => {
      actif = false;
    };
  }, [loaded, checkAuth]);

  const pret = loaded && authChecked;

  return (
    <View style={{ flex: 1 }}>
      {pret && <RootLayoutNav />}
      {!splashTermine && (
        <SplashAnimee
          pret={pret}
          onAffichee={masquerSplashNatif}
          onTerminee={terminerSplash}
        />
      )}
    </View>
  );
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const role = useAuthStore((state) => state.role);
  const segments = useSegments();
  const router = useRouter();

  const theme = useMemo<NavigationThemeProp>(
    () => buildNavigationTheme(colorScheme === 'dark'),
    [colorScheme],
  );

  // Synchronisation de la file de distributions uniquement pendant une session active.
  useEffect(() => {
    if (!isAuthenticated) return;
    let actif = true;
    let arreterSynchronisation: (() => void) | undefined;
    void demarrerSynchronisationDistributions()
      .then((desabonner) => {
        if (!actif) desabonner();
        else arreterSynchronisation = desabonner;
      })
      .catch(() => undefined);
    return () => {
      actif = false;
      arreterSynchronisation?.();
    };
  }, [isAuthenticated]);

  /**
   * Garde d'accès globale :
   * - aucune session -> LoginScreen, quelle que soit la route demandée (deep link inclus) ;
   * - session active sur LoginScreen -> route d'accueil exacte du rôle.
   * L'index (« / ») gère lui-même sa redirection pour éviter un double replace.
   */
  useEffect(() => {
    const firstSegment = (segments as string[])[0];
    const isIndexRoute = firstSegment === undefined;
    if (isIndexRoute) return;

    const isLoginRoute = firstSegment === 'LoginScreen';
    const isForbiddenLegacyRoute =
      firstSegment === 'inventaire' ||
      firstSegment === 'transfers';

    if (isAuthenticated && isForbiddenLegacyRoute) {
      router.replace(getRoleInitialRoute(role) as Href);
      return;
    }

    if (!isAuthenticated && !isLoginRoute) {
      router.replace(RoleRoutes.CONNEXION as Href);
      return;
    }

    if (isAuthenticated && isLoginRoute) {
      router.replace(getRoleInitialRoute(role) as Href);
    }
  }, [isAuthenticated, role, segments, router]);

  return (
    <ThemeProvider value={theme}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="LoginScreen" options={{ headerShown: false }} />
        <Stack.Screen name="canal" options={{ title: 'Espace Terrain' }} />
        <Stack.Screen name="activation-qr" options={{ title: 'Activation QR code' }} />
        <Stack.Screen name="ResponsableEntrepriseLookupScreen" options={{ headerShown: false }} />
      </Stack>
    </ThemeProvider>
  );
}
