import { useAuthStore } from '../store/auth.store';
import { authStorage } from './auth.storage';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';
let renouvellementEnCours: Promise<string | null> | null = null;

function effacerSessionLocale(): void {
  void authStorage.clearAuth();
  useAuthStore.setState({
    user: null,
    role: null,
    token: null,
    isAuthenticated: false,
  });
}

async function renouvelerSession(): Promise<string | null> {
  if (renouvellementEnCours) return renouvellementEnCours;
  renouvellementEnCours = (async () => {
    const refreshToken = await authStorage.getRefreshToken();
    if (!refreshToken) return null;

    let response: Response;
    try {
      response = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-channel': 'MOBILE' },
        body: JSON.stringify({ refreshToken }),
      });
    } catch {
      // Une panne réseau temporaire ne doit pas effacer la session stockée.
      return null;
    }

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

    await authStorage.setAccessToken(accessToken);
    await authStorage.setRefreshToken(nouveauRefresh);
    useAuthStore.setState({ token: accessToken, isAuthenticated: true });
    return accessToken;
  })().finally(() => {
    renouvellementEnCours = null;
  });
  return renouvellementEnCours;
}

/** Fetch Mobile authentifié, renouvelle une fois les jetons après un 401. */
export async function authenticatedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const accessToken = await authStorage.getAccessToken();
  headers.set('x-channel', headers.get('x-channel') || 'MOBILE');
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
