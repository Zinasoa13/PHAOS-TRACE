import { useAuthStore } from '../store/auth.store';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';
let renouvellementEnCours: Promise<string | null> | null = null;

function lireTokenLocal(cle: 'access_token' | 'refresh_token'): string | null {
  try {
    return localStorage.getItem(cle);
  } catch {
    return null;
  }
}

function effacerSessionLocale(): void {
  for (const cle of ['access_token', 'refresh_token']) {
    try { localStorage.removeItem(cle); } catch { /* best-effort purge */ }
  }
  useAuthStore.setState({
    user: null,
    role: null,
    subRole: null,
    sous_role: null,
    accessToken: null,
    refreshToken: null,
    isAuthenticated: false,
  });
}

async function renouvelerSession(): Promise<string | null> {
  if (renouvellementEnCours) return renouvellementEnCours;

  const renouvellement = (async () => {
    const refreshToken = useAuthStore.getState().refreshToken || lireTokenLocal('refresh_token');
    if (!refreshToken) return null;

    try {
      const response = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-channel': 'WEB' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!response.ok) {
        effacerSessionLocale();
        return null;
      }

      const body = await response.json().catch(() => ({}));
      const accessToken = body.access_token || body.accessToken || body.data?.accessToken;
      const nouveauRefresh = body.refresh_token || body.refreshToken || body.data?.refreshToken || refreshToken;
      if (typeof accessToken !== 'string' || typeof nouveauRefresh !== 'string') {
        effacerSessionLocale();
        return null;
      }

      localStorage.setItem('access_token', accessToken);
      localStorage.setItem('refresh_token', nouveauRefresh);
      useAuthStore.setState({ accessToken, refreshToken: nouveauRefresh, isAuthenticated: true });
      return accessToken;
    } catch {
      return null;
    }
  })();
  renouvellementEnCours = renouvellement.finally(() => {
    renouvellementEnCours = null;
  });
  return renouvellementEnCours;
}

/** Fetch authentifié Web, avec renouvellement unique et retry après un 401. */
export async function authenticatedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const accessToken = useAuthStore.getState().accessToken || lireTokenLocal('access_token');
  headers.set('x-channel', headers.get('x-channel') || 'WEB');
  headers.delete('Authorization');
  headers.delete('authorization');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(input, { ...init, headers });
  if (response.status !== 401 || !accessToken) return response;

  const nouveauToken = await renouvelerSession();
  if (!nouveauToken || nouveauToken === accessToken) return response;
  headers.set('Authorization', `Bearer ${nouveauToken}`);
  const nouvelleReponse = await fetch(input, { ...init, headers });
  if (nouvelleReponse.status === 401) effacerSessionLocale();
  return nouvelleReponse;
}
