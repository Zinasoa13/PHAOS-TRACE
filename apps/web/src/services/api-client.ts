import { renewWebSession } from './auth.api';
import { useAuthStore } from '../store/auth.store';

function clearLocalAuth(): void {
  useAuthStore.setState({ user: null, role: null, subRole: null, sous_role: null, accessToken: null, isAuthenticated: false, isLoading: false });
}

function avecToken(init: RequestInit, token: string | null): RequestInit {
  const headers = new Headers(init.headers);
  headers.set('x-channel', headers.get('x-channel') || 'WEB');
  headers.delete('authorization');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return { ...init, headers, credentials: init.credentials ?? 'include' };
}

/** Fetch protégée : un refresh partagé et un rejeu maximum par requête. */
export async function authenticatedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const tokenInitial = useAuthStore.getState().accessToken;
  let tokenPourRequete = tokenInitial;

  if (!tokenPourRequete) {
    try {
      const session = await renewWebSession();
      if (session) {
        tokenPourRequete = session.accessToken;
        useAuthStore.setState({
          user: session.user, role: session.user.role?.name ?? null,
          subRole: session.user.subRole ?? session.user.sous_role ?? null,
          sous_role: session.user.subRole ?? session.user.sous_role ?? null,
          accessToken: session.accessToken, isAuthenticated: true, isLoading: false,
        });
      } else {
        clearLocalAuth();
      }
    } catch {
      // A temporary refresh failure must not be rewritten as a logout or hidden 401.
    }
  }

  let response = await fetch(input, avecToken(init, tokenPourRequete));
  if (response.status !== 401) return response;

  const latestAccessToken = useAuthStore.getState().accessToken;
  if (latestAccessToken && latestAccessToken !== tokenPourRequete) {
    tokenPourRequete = latestAccessToken;
  } else {
    try {
      const session = await renewWebSession();
      if (!session) {
        clearLocalAuth();
        return response;
      }
      tokenPourRequete = session.accessToken;
      useAuthStore.setState({
        user: session.user, role: session.user.role?.name ?? null,
        subRole: session.user.subRole ?? session.user.sous_role ?? null,
        sous_role: session.user.subRole ?? session.user.sous_role ?? null,
        accessToken: session.accessToken, isAuthenticated: true, isLoading: false,
      });
    } catch {
      return response;
    }
  }

  response = await fetch(input, avecToken(init, tokenPourRequete));
  if (response.status === 401) clearLocalAuth();
  return response;
}
