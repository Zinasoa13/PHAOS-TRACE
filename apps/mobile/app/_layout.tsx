import { useFonts } from 'expo-font';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  router,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useMemo } from 'react';
import 'react-native-reanimated';

import { useColorScheme } from '@/components/useColorScheme';
import { useAuthStore } from '../src/store/auth.store';
import { getRoleInitialRoute } from '../src/navigation/roleRoutes';
import { demarrerSynchronisationDistributions } from '../src/services/distribution-sync.service';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  // Ensure that reloading on `/modal` keeps a back button present.
  anchor: '(tabs)',
};

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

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

  const checkAuth = useAuthStore((state) => state.checkAuth);

  // Expo Router uses Error Boundaries to catch errors in the navigation tree.
  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    async function prepare() {
      await checkAuth();
      if (loaded) {
        await SplashScreen.hideAsync();
      }
    }
    if (loaded) {
      void prepare();
    }
  }, [loaded, checkAuth]);

  if (!loaded) {
    return null;
  }

  return <RootLayoutNav />;
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { isAuthenticated, role } = useAuthStore();

  const theme = useMemo<NavigationThemeProp>(
    () => buildNavigationTheme(colorScheme === 'dark'),
    [colorScheme],
  );

  useEffect(() => {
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
  }, []);

  // Redirection conditionnelle post-connexion ou retour à la connexion
  useEffect(() => {
    if (isAuthenticated) {
      const target = getRoleInitialRoute(role || undefined);
      router.replace(target as any);
    } else {
      router.replace('/LoginScreen' as any);
    }
  }, [isAuthenticated, role]);

  return (
    <ThemeProvider value={theme}>
      <Stack>
        <Stack.Screen name="LoginScreen" options={{ headerShown: false }} />
        <Stack.Screen name="DistributeurScreen" options={{ headerShown: false }} />
        <Stack.Screen name="ResponsableEntrepriseLookupScreen" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="products" options={{ headerShown: false }} />
        <Stack.Screen name="distributions" options={{ title: 'Nouvelle distribution' }} />
        <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
      </Stack>
    </ThemeProvider>
  );
}