import { create } from 'zustand';
import { authStorage } from '../services/auth.storage';
import { logoutApi, refreshMobileSession } from '../services/auth.api';
import { getRoleInitialRoute, RoleRoutes } from '../navigation/roleRoutes';

// Adresse de l'API (configurable via variable d'environnement ou fallback local)
const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';
let logoutEnCours: Promise<void> | null = null;

export interface MobileUserProfile {
  id: string;
  username: string;
  nom_utilisateur?: string;
  email: string;
  firstName?: string;
  lastName?: string;
  phoneNumber?: string;
  subRole?: string;
  sous_role?: string;
  dolibarrTiersId?: string;
  dolibarr_tiers_id?: string;
  isActive?: boolean;
  est_actif?: boolean;
  agentType?: string;
  role: {
    id: string;
    name: string;
    label?: string;
  };
  organization?: {
    id: string;
    name: string;
    code?: string;
    type?: string;
  } | null;
  permissions?: string[];
}

interface MobileAuthState {
  user: MobileUserProfile | null;
  role: string | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  subscriptionBlocked: boolean;
  subscriptionBlockedMessage: string | null;

  // Actions
  login: (identifier: string, password: string) => Promise<string>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<boolean>;
  clearError: () => void;
  setSubscriptionBlocked: (message?: string) => void;
  clearSubscriptionBlocked: () => void;
}

export const useAuthStore = create<MobileAuthState>((set, get) => ({
  user: null,
  role: null,
  token: null,
  isAuthenticated: false,
  isLoading: false,
  error: null,
  subscriptionBlocked: false,
  subscriptionBlockedMessage: null,

  login: async (identifier: string, password: string) => {
    set({ isLoading: true, error: null });

    const isEmail = identifier.includes('@');
    const payload = {
      username: identifier.trim(),
      email: isEmail ? identifier.trim() : undefined,
      password,
    };

    try {
      const response = await fetch(`${API_BASE}/api/v1/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-channel': 'MOBILE',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 401) {
          throw new Error(data.message || 'Identifiants incorrects ou compte inactif.');
        }
        if (response.status === 403) {
          throw new Error(data.message || "Accès refusé : votre profil n'est pas autorisé sur l'application mobile.");
        }
        if (response.status === 400) {
          const msg = Array.isArray(data.message) ? data.message.join(' | ') : data.message;
          throw new Error(msg || 'Veuillez vérifier les informations saisies.');
        }
        throw new Error(data.message || `Erreur serveur (${response.status}).`);
      }

      const accessToken = data.access_token || data.accessToken || data.data?.accessToken;
      const refreshToken = data.refresh_token || data.refreshToken || data.data?.refreshToken;
      const user = data.user || data.profil || data.data?.user;

      if (typeof accessToken !== 'string' || typeof refreshToken !== 'string' || !user) {
        throw new Error('Réponse invalide du serveur.');
      }

      // Persistance sécurisée via Expo SecureStore
      try {
        await authStorage.setAccessToken(accessToken);
        if (refreshToken) await authStorage.setRefreshToken(refreshToken);
        await authStorage.setUser(user);
      } catch (storageError) {
        await authStorage.clearAuth();
        throw storageError;
      }

      const roleName = user.role?.name || null;

      set({
        user,
        role: roleName,
        token: accessToken,
        isAuthenticated: true,
        isLoading: false,
        error: null,
        subscriptionBlocked: false,
        subscriptionBlockedMessage: null,
      });

      return getRoleInitialRoute(roleName || undefined);
    } catch (err: any) {
      const message = err.message || 'Impossible de se connecter.';
      set({ isLoading: false, error: message });
      throw err;
    }
  },

  logout: () => {
    if (logoutEnCours) return logoutEnCours;
    const accessToken = get().token;
    logoutEnCours = (async () => {
      try {
        const refreshToken = await authStorage.getRefreshToken();
        await logoutApi(accessToken, refreshToken);
      } catch {
        // L'effacement local doit aussi aboutir hors réseau ou après expiration du JWT.
      } finally {
        await authStorage.clearAuth();
        set({
          user: null,
          role: null,
          token: null,
          isAuthenticated: false,
          isLoading: false,
          error: null,
          subscriptionBlocked: false,
          subscriptionBlockedMessage: null,
        });
        logoutEnCours = null;
      }
    })();
    return logoutEnCours;
  },

  checkAuth: async () => {
    set({ isLoading: true });
    let token: string | null = null;
    let user: MobileUserProfile | null = null;
    try {
      token = await authStorage.getAccessToken();
      user = await authStorage.getUser<MobileUserProfile>();
      const refreshToken = await authStorage.getRefreshToken();
      if (!refreshToken) {
        await authStorage.clearAuth();
        set({ token: null, user: null, role: null, isAuthenticated: false, isLoading: false });
        return false;
      }

      if (token && user) {
        try {
          const response = await fetch(`${API_BASE}/api/v1/auth/me`, {
            headers: { Authorization: `Bearer ${token}`, 'x-channel': 'MOBILE' },
          });
          if (response.ok) {
            const body = await response.json().catch(() => ({}));
            const profile = (body.data || body) as MobileUserProfile;
            await authStorage.setUser(profile);
            set({ token, user: profile, role: profile.role?.name || null, isAuthenticated: true, isLoading: false, error: null });
            return true;
          }
          if (response.status !== 401 && response.status < 500) {
            await authStorage.clearAuth();
            set({ token: null, user: null, role: null, isAuthenticated: false, isLoading: false });
            return false;
          }
        } catch {
          // Keep a cached profile available offline; protected API requests still validate tokens server-side.
          set({ token, user, role: user.role?.name || null, isAuthenticated: true, isLoading: false, error: null });
          return true;
        }
      }

      const renewed = await refreshMobileSession(refreshToken);
      if (!renewed) {
        await authStorage.clearAuth();
        set({ token: null, user: null, role: null, isAuthenticated: false, isLoading: false, error: null });
        return false;
      }
      await authStorage.setAccessToken(renewed.accessToken);
      await authStorage.setRefreshToken(renewed.refreshToken);
      const profile = (renewed.user as MobileUserProfile | undefined) || user;
      if (profile) await authStorage.setUser(profile);
      set({ token: renewed.accessToken, user: profile ?? null, role: profile?.role?.name || null, isAuthenticated: Boolean(profile), isLoading: false, error: null });
      return Boolean(profile);
    } catch {
      if (token && user) {
        set({ token, user, role: user.role?.name || null, isAuthenticated: true, isLoading: false });
        return true;
      }
      set({ token: null, user: null, role: null, isAuthenticated: false, isLoading: false });
      return false;
    }
  },

  clearError: () => set({ error: null }),
  setSubscriptionBlocked: (message) =>
    set({
      subscriptionBlocked: true,
      subscriptionBlockedMessage:
        message ||
        "Abonnement expiré ou inactif : le scan de numéro de série et la recherche de produits sont bloqués. Contactez le Superadmin.",
    }),
  clearSubscriptionBlocked: () =>
    set({
      subscriptionBlocked: false,
      subscriptionBlockedMessage: null,
    }),
}));
