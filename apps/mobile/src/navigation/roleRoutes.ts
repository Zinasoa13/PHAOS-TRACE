/**
 * Définition et mappage des routes de navigation selon les rôles utilisateurs.
 */

export const RoleRoutes = {
  FIELD_AGENT: '/(tabs)',
  DISTRIBUTOR: '/DistributeurScreen',
  COMPANY_MANAGER: '/ResponsableEntrepriseLookupScreen',
  SUPER_ADMIN: '/(tabs)',
  LOGIN: '/LoginScreen',
} as const;

/**
 * Retourne la route d'accueil initiale selon le rôle attribué à l'utilisateur.
 * Un agent terrain est dirigé vers l'espace d'opérations terrain /(tabs).
 */
export function getRoleInitialRoute(roleName?: string): string {
  if (!roleName) return RoleRoutes.LOGIN;
  const upper = roleName.toUpperCase();

  switch (upper) {
    case 'FIELD_AGENT':
    case 'AGENT_TERRAIN':
      return RoleRoutes.FIELD_AGENT;

    case 'COMPANY_MANAGER':
    case 'RESPONSABLE_ENTREPRISE':
      return RoleRoutes.COMPANY_MANAGER;

    case 'SUPER_ADMIN':
    case 'SUPERADMIN':
      return RoleRoutes.SUPER_ADMIN;

    default:
      return RoleRoutes.FIELD_AGENT;
  }
}
