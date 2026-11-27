import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { loginApi, logoutApi, type UserProfile, type LoginCredentials } from '../services/auth.api';

/**
 * Mappe le nom de rôle vers la route de redirection par défaut.
 * SUPER_ADMIN -> /admin
 * COMPANY_MANAGER -> /company
 * STOCK_MANAGER -> /admin/fiches (ou /stock)
 * FIELD_AGENT -> /company/verif (ou /field)
 * MINISTRY / DONOR -> /institution
 */
export function getRoleDefaultPath(roleName?: string): string {
  if (!roleName) return '/';
  const r = roleName.toUpperCase();

  if (r === 'SUPER_ADMIN' || r === 'SUPERADMIN') {
    return '/admin';
  }
  if (r === 'COMPANY_MANAGER' || r === 'RESPONSABLE_ENTREPRISE') {
    return '/company';
  }
  if (r === 'STOCK_MANAGER' || r === 'RESPONSABLE_STOCK') {
    return '/company';
  }
  if (r === 'FIELD_AGENT' || r === 'AGENT_TERRAIN') {
    return '/company/verif';
  }
  if (r === 'MINISTRY' || r === 'DONOR' || r === 'MINISTERE' || r === 'BAILLEUR') {
    return '/institution';
  }
  return '/';
}

interface AuthState {
  user: UserProfile | null;
  role: string | null;
  subRole: string | null;
  sous_role: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;

  // Actions
  login: (credentials: LoginCredentials) => Promise<string>;
  logout: () => Promise<void>;
  clearError: () => void;
  setUser: (user: UserProfile) => void;
}

let logoutEnCours: Promise<void> | null = null;

function lireJetonLocal(cle: 'access_token' | 'refresh_token'): string | null {
  try { return localStorage.getItem(cle); } catch { return null; }
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      role: null,
      subRole: null,
      sous_role: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,

      login: async (credentials) => {
        set({ isLoading: true, error: null });
        try {
          const res = await loginApi(credentials);
          const roleName = res.user?.role?.name || null;
          const subRole = res.user?.subRole || res.user?.sous_role || null;

          // Sauvegarde des tokens pour les services annexes
          try {
            if (res.accessToken) localStorage.setItem('access_token', res.accessToken);
            if (res.refreshToken) localStorage.setItem('refresh_token', res.refreshToken);
          } catch (storageError) {
            for (const cle of ['access_token', 'refresh_token']) {
              try { localStorage.removeItem(cle); } catch { /* best-effort purge */ }
            }
            throw storageError;
          }

          set({
            user: res.user,
            role: roleName,
            subRole,
            sous_role: subRole,
            accessToken: res.accessToken,
            refreshToken: res.refreshToken || null,
            isAuthenticated: true,
            isLoading: false,
            error: null,
          });

          return getRoleDefaultPath(roleName || undefined);
        } catch (err: any) {
          const message = err.message || 'Erreur lors de la connexion.';
          set({ isLoading: false, error: message });
          throw err;
        }
      },

      logout: () => {
        if (logoutEnCours) return logoutEnCours;
        const state = get();
        const accessToken = state.accessToken || lireJetonLocal('access_token');
        const refreshToken = state.refreshToken || lireJetonLocal('refresh_token');

        logoutEnCours = (async () => {
          try {
            await logoutApi(accessToken, refreshToken);
          } catch {
            // Toujours terminer la deconnexion locale, meme si l'API est indisponible.
          } finally {
            for (const cle of ['access_token', 'refresh_token']) {
              try { localStorage.removeItem(cle); } catch { /* best-effort purge */ }
            }
            set({
              user: null,
              role: null,
              subRole: null,
              sous_role: null,
              accessToken: null,
              refreshToken: null,
              isAuthenticated: false,
              isLoading: false,
              error: null,
            });
            logoutEnCours = null;
          }
        })();
        return logoutEnCours;
      },

      clearError: () => set({ error: null }),

      setUser: (user) => {
        const roleName = user?.role?.name || null;
        const subRole = user?.subRole || user?.sous_role || null;
        set({
          user,
          role: roleName,
          subRole,
          sous_role: subRole,
        });
      },
    }),
    {
      name: 'phaos_web_auth',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        user: state.user,
        role: state.role,
        subRole: state.subRole,
        sous_role: state.sous_role,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        isAuthenticated: state.isAuthenticated,
      }),
    },
  ),
);
