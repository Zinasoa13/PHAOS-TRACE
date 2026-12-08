import { create } from 'zustand';
import { loginApi, logoutApi, renewWebSession, type UserProfile, type LoginCredentials } from '../services/auth.api';

export function getRoleDefaultPath(roleName?: string): string {
  if (!roleName) return '/';
  const role = roleName.toUpperCase();
  if (role === 'SUPER_ADMIN' || role === 'SUPERADMIN') return '/admin';
  if (role === 'STOCK_MANAGER' || role === 'RESPONSABLE_STOCK') return '/admin/qrcodes/activation';
  if (role === 'COMPANY_MANAGER' || role === 'RESPONSABLE_ENTREPRISE') return '/company';
  if (role === 'FIELD_AGENT' || role === 'AGENT_TERRAIN') return '/company/verif';
  if (role === 'MINISTRY' || role === 'DONOR' || role === 'MINISTERE' || role === 'BAILLEUR') return '/institution';
  return '/';
}

export interface SubscriptionExpiredInfo {
  message?: string;
  dateExpiration?: string;
  pourcentageRestant?: number;
}

interface AuthState {
  user: UserProfile | null;
  role: string | null;
  subRole: string | null;
  sous_role: string | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  subscriptionExpired: boolean;
  subscriptionExpiredInfo: SubscriptionExpiredInfo | null;
  login: (credentials: LoginCredentials) => Promise<string>;
  logout: () => Promise<void>;
  restoreSession: () => Promise<void>;
  clearError: () => void;
  setUser: (user: UserProfile) => void;
  setSubscriptionExpired: (info?: SubscriptionExpiredInfo) => void;
  clearSubscriptionExpired: () => void;
}

let logoutEnCours: Promise<void> | null = null;
let restaurationEnCours: Promise<void> | null = null;

function clearLegacyBrowserTokens(): void {
  try {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('phaos_web_auth');
  } catch { /* Ignore unavailable storage; current tokens remain memory-only. */ }
}

function profileState(user: UserProfile) {
  const role = user.role?.name || null;
  const subRole = user.subRole || user.sous_role || null;
  return { user, role, subRole, sous_role: subRole, isAuthenticated: true };
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  role: null,
  subRole: null,
  sous_role: null,
  accessToken: null,
  isAuthenticated: false,
  isLoading: true,
  error: null,
  subscriptionExpired: false,
  subscriptionExpiredInfo: null,

  restoreSession: () => {
    if (restaurationEnCours) return restaurationEnCours;
    restaurationEnCours = (async () => {
      clearLegacyBrowserTokens();
      set({ isLoading: true });
      try {
        const session = await renewWebSession();
        if (session) {
          set({ ...profileState(session.user), accessToken: session.accessToken, isLoading: false, error: null });
        } else {
          set({ user: null, role: null, subRole: null, sous_role: null, accessToken: null, isAuthenticated: false, isLoading: false });
        }
      } catch {
        // Temporary network/API failures do not destroy a server-side cookie session.
        set({ isLoading: false, isAuthenticated: false });
      }
    })().finally(() => { restaurationEnCours = null; });
    return restaurationEnCours;
  },

  login: async (credentials) => {
    set({ isLoading: true, error: null });
    try {
      const result = await loginApi(credentials);
      clearLegacyBrowserTokens();
      set({
        ...profileState(result.user),
        accessToken: result.accessToken,
        isLoading: false,
        error: null,
        subscriptionExpired: false,
        subscriptionExpiredInfo: null,
      });
      return getRoleDefaultPath(result.user.role?.name);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erreur lors de la connexion.';
      set({ isLoading: false, error: message });
      throw error;
    }
  },

  logout: () => {
    if (logoutEnCours) return logoutEnCours;
    const token = get().accessToken;
    logoutEnCours = (async () => {
      try { await logoutApi(token); }
      catch { /* Local sign-out must finish even when the API is unreachable. */ }
      finally {
        clearLegacyBrowserTokens();
        set({
          user: null,
          role: null,
          subRole: null,
          sous_role: null,
          accessToken: null,
          isAuthenticated: false,
          isLoading: false,
          error: null,
          subscriptionExpired: false,
          subscriptionExpiredInfo: null,
        });
        logoutEnCours = null;
      }
    })();
    return logoutEnCours;
  },

  clearError: () => set({ error: null }),
  setUser: (user) => set(profileState(user)),
  setSubscriptionExpired: (info) =>
    set({
      subscriptionExpired: true,
      subscriptionExpiredInfo: info ?? null,
    }),
  clearSubscriptionExpired: () =>
    set({
      subscriptionExpired: false,
      subscriptionExpiredInfo: null,
    }),
}));
