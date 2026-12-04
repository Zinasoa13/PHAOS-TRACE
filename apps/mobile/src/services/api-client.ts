import { getAuthSessionBridge } from './auth-session';
import { authStorage } from './auth.storage';
import { refreshMobileSession } from './auth.api';

let renouvellementEnCours: Promise<string | null> | null = null;

async function effacerSessionLocale(): Promise<void> {
  await authStorage.clearAuth();
  // Le store s'enregistre via auth-session.ts : aucun import direct api-client -> store.
  getAuthSessionBridge()?.resetSession();
}

async function verifierAbonnementExpire(response: Response): Promise<void> {
  if (response.status !== 403) return;
  try {
    const body = await response.clone().json();
    if (body && typeof body === 'object' && body.code === 'SUBSCRIPTION_EXPIRED') {
      getAuthSessionBridge()?.notifySubscriptionBlocked(
        typeof body.message === 'string' ? body.message : undefined,
      );
    }
  } catch {
    // Corps non-JSON ignoré
  }
}

async function renouvelerSession(tokenUtilise: string | null): Promise<string | null> {
  if (renouvellementEnCours) return renouvellementEnCours;
  renouvellementEnCours = (async () => {
    const tokenActuel = await authStorage.getAccessToken();
    if (tokenActuel && tokenUtilise && tokenActuel !== tokenUtilise) return tokenActuel;

    const refreshToken = await authStorage.getRefreshToken();
    if (!refreshToken) {
      await effacerSessionLocale();
      return null;
    }

    let renewed: Awaited<ReturnType<typeof refreshMobileSession>>;
    try {
      renewed = await refreshMobileSession(refreshToken);
    } catch {
      // Ne pas fermer une session locale à cause d'une panne réseau momentanée.
      return null;
    }
    if (!renewed) {
      await effacerSessionLocale();
      return null;
    }

    try {
      await authStorage.setAccessToken(renewed.accessToken);
      await authStorage.setRefreshToken(renewed.refreshToken);
      const user = renewed.user;
      if (user) await authStorage.setUser(user);
    } catch {
      await effacerSessionLocale();
      return null;
    }
    getAuthSessionBridge()?.setRenewedToken(renewed.accessToken);
    return renewed.accessToken;
  })().finally(() => { renouvellementEnCours = null; });
  return renouvellementEnCours;
}

/** Authenticated Fetch Expo: one shared refresh and at most one replay. */
export async function authenticatedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  let tokenUtilise = await authStorage.getAccessToken();
  const headers = new Headers(init.headers);
  headers.set('x-channel', headers.get('x-channel') || 'MOBILE');
  headers.delete('authorization');

  if (!tokenUtilise) tokenUtilise = await renouvelerSession(null);
  if (tokenUtilise) headers.set('Authorization', `Bearer ${tokenUtilise}`);
  let response = await fetch(input, { ...init, headers });
  if (response.status !== 401) {
    await verifierAbonnementExpire(response);
    return response;
  }

  const tokenActuel = await authStorage.getAccessToken();
  const tokenRejeu = tokenActuel && tokenActuel !== tokenUtilise
    ? tokenActuel
    : await renouvelerSession(tokenUtilise);
  if (!tokenRejeu || tokenRejeu === tokenUtilise) return response;

  headers.set('Authorization', `Bearer ${tokenRejeu}`);
  response = await fetch(input, { ...init, headers });
  if (response.status === 401) await effacerSessionLocale();
  await verifierAbonnementExpire(response);
  return response;
}
