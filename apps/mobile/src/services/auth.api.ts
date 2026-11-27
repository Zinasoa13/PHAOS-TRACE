const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

/** Révoque la session avant l'effacement des jetons sur l'appareil. */
export async function logoutApi(accessToken: string | null, refreshToken: string | null): Promise<void> {
  if (!accessToken || !refreshToken) return;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const envoyerLogout = (bearer: string, jetonRefresh: string) => fetch(`${API_BASE}/api/v1/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-channel': 'MOBILE',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({ refreshToken: jetonRefresh }),
      signal: controller.signal,
    });
    let response = await envoyerLogout(accessToken, refreshToken);
    if (response.status === 401) {
      const refreshResponse = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-channel': 'MOBILE' },
        body: JSON.stringify({ refreshToken }),
        signal: controller.signal,
      });
      if (refreshResponse.ok) {
        const body = await refreshResponse.json().catch(() => ({}));
        const accessRenouvele = body.access_token || body.accessToken || body.data?.accessToken;
        const refreshRenouvele = body.refresh_token || body.refreshToken || body.data?.refreshToken;
        if (typeof accessRenouvele === 'string' && typeof refreshRenouvele === 'string') {
          response = await envoyerLogout(accessRenouvele, refreshRenouvele);
        }
      }
    }
    if (!response.ok) {
      throw new Error(`La révocation de la session a échoué (${response.status}).`);
    }
  } finally {
    clearTimeout(timeout);
  }
}
