/**
 * Service API d'authentification pour l'application Web.
 * Gère l'appel à POST /api/v1/auth/login avec gestion fine des erreurs HTTP (400, 401, 403, 500).
 */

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
  lastLoginAt?: string;
}

export interface LoginResponse {
  success: boolean;
  message: string;
  accessToken: string;
  access_token: string;
  refreshToken?: string;
  refresh_token?: string;
  user: UserProfile;
  profil: UserProfile;
}

export interface LoginCredentials {
  identifier: string; // Email ou nom d'utilisateur
  password: string;
}

/**
 * Effectue une requête de connexion vers le backend PHAOS TRACE.
 * Transmet le header x-channel: WEB requis par la matrice de contrôle d'accès.
 */
export async function loginApi(credentials: LoginCredentials): Promise<LoginResponse> {
  const { identifier, password } = credentials;

  // Détection si l'identifiant est un email ou un username
  const isEmail = identifier.includes('@');
  const payload = {
    username: identifier.trim(),
    email: isEmail ? identifier.trim() : undefined,
    password,
  };

  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-channel': 'WEB',
      },
      body: JSON.stringify(payload),
    });
  } catch (netErr: any) {
    throw new Error("Impossible de contacter le serveur. Vérifiez votre connexion.");
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    // 401 : Identifiants incorrects ou compte inactif/suspendu
    if (response.status === 401) {
      throw new Error(data.message || 'Identifiants incorrects ou compte utilisateur inactif.');
    }
    // 403 : Accès interdit sur le canal Web pour ce rôle
    if (response.status === 403) {
      throw new Error(data.message || "Accès refusé : ce profil n'est pas autorisé sur le portail Web.");
    }
    // 400 : Champs invalides / validation pipe
    if (response.status === 400) {
      const msg = Array.isArray(data.message) ? data.message.join(' | ') : data.message;
      throw new Error(msg || 'Les champs fournis sont invalides.');
    }
    // Autre erreur HTTP
    throw new Error(data.message || `Erreur serveur (${response.status}).`);
  }

  // Normalisation du retour
  const accessToken = data.access_token || data.accessToken || data.data?.accessToken;
  const refreshToken = data.refresh_token || data.refreshToken || data.data?.refreshToken;
  const user = data.user || data.profil || data.data?.user;

  return {
    success: true,
    message: data.message || 'Authentification réussie.',
    accessToken,
    access_token: accessToken,
    refreshToken,
    refresh_token: refreshToken,
    user,
    profil: user,
  };
}

/**
 * Appel facultatif de déconnexion côté serveur.
 */
export async function logoutApi(accessToken: string | null, refreshToken: string | null): Promise<void> {
  if (!accessToken || !refreshToken) return;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const envoyerLogout = (bearer: string, jetonRefresh: string) => fetch(`${API_BASE}/api/v1/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-channel': 'WEB',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({ refreshToken: jetonRefresh }),
      signal: controller.signal,
    });
    let response = await envoyerLogout(accessToken, refreshToken);
    if (response.status === 401) {
      // Un access token expiré peut encore accompagner un refresh token valide.
      const refreshResponse = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-channel': 'WEB' },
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
      throw new Error(`La revocation de la session a echoue (${response.status}).`);
    }
  } finally {
    clearTimeout(timeout);
  }
}
