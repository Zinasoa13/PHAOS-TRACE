const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export interface UserProfile {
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
  role: { id: string; name: string; label?: string };
  organization?: { id: string; name: string; code?: string; type?: string } | null;
  permissions?: string[];
  lastLoginAt?: string;
}

export interface LoginResponse {
  success: boolean;
  message: string;
  accessToken: string;
  access_token: string;
  user: UserProfile;
  profil: UserProfile;
}

export interface LoginCredentials { identifier: string; password: string }
export interface WebSessionRefresh { accessToken: string; user: UserProfile }

let renouvellementWebEnCours: Promise<WebSessionRefresh | null> | null = null;

export async function loginApi(credentials: LoginCredentials): Promise<LoginResponse> {
  const isEmail = credentials.identifier.includes('@');
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/v1/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'x-channel': 'WEB' },
      body: JSON.stringify({ username: credentials.identifier.trim(), email: isEmail ? credentials.identifier.trim() : undefined, password: credentials.password }),
    });
  } catch {
    throw new Error('Impossible de contacter le serveur. Vérifiez votre connexion.');
  }

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = Array.isArray(body.message) ? body.message.join(' | ') : body.message;
    if (response.status === 401) throw new Error(message || 'Identifiants incorrects ou compte inactif.');
    if (response.status === 403) throw new Error(message || 'Accès refusé pour ce profil sur le Web.');
    if (response.status === 400) throw new Error(message || 'Les champs fournis sont invalides.');
    throw new Error(message || `Erreur serveur (${response.status}).`);
  }

  const accessToken = body.access_token || body.accessToken || body.data?.accessToken;
  const user = body.user || body.profil || body.data?.user;
  if (typeof accessToken !== 'string' || !user) throw new Error('Réponse de connexion invalide.');
  return { success: true, message: body.message || 'Authentification réussie.', accessToken, access_token: accessToken, user, profil: user };
}

/** Uses the HttpOnly refresh cookie. Only one refresh is sent at a time per browser tab. */
export function renewWebSession(): Promise<WebSessionRefresh | null> {
  if (renouvellementWebEnCours) return renouvellementWebEnCours;
  renouvellementWebEnCours = (async () => {
    const response = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'x-channel': 'WEB' },
      body: '{}',
    });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw new Error(`Renouvellement temporairement indisponible (${response.status}).`);
    const body = await response.json().catch(() => ({}));
    const accessToken = body.access_token || body.accessToken || body.data?.accessToken;
    const user = body.user || body.data?.user;
    if (typeof accessToken !== 'string' || !user) throw new Error('Réponse de renouvellement invalide.');
    return { accessToken, user };
  })().finally(() => { renouvellementWebEnCours = null; });
  return renouvellementWebEnCours;
}

/** Revokes the session before the local access token is removed. */
export async function logoutApi(accessToken: string | null): Promise<void> {
  if (!accessToken) return;
  const envoyerLogout = (token: string) => fetch(`${API_BASE}/api/v1/auth/logout`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'x-channel': 'WEB', Authorization: `Bearer ${token}` },
    body: '{}',
  });

  let response = await envoyerLogout(accessToken);
  if (response.status === 401) {
    const renewed = await renewWebSession();
    if (renewed) response = await envoyerLogout(renewed.accessToken);
  }
  if (!response.ok) throw new Error(`La révocation de la session a échoué (${response.status}).`);
}
