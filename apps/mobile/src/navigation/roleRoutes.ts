/**
 * Routes Expo Router cibles par rôle.
 *
 * Les valeurs sont des chemins réels exposés par le dossier `app/`.
 * Ne jamais y remettre des noms de routes React Navigation (ex. « CanalTerrain »),
 * car Expo Router les interpréterait comme des URL inexistantes.
 */
export const RoleRoutes = {
  LOGIN: '/LoginScreen',
  FIELD_AGENT_CHANNEL: '/canal',
  DISTRIBUTOR: '/canal',
  COMPANY_MANAGER: '/ResponsableEntrepriseLookupScreen',
  STOCK_MANAGER: '/ResponsableEntrepriseLookupScreen',
  SUPER_ADMIN: '/ResponsableEntrepriseLookupScreen',
} as const;

export type RoleRoute = (typeof RoleRoutes)[keyof typeof RoleRoutes];

export function getRoleInitialRoute(roleName?: string | null): RoleRoute {
  if (!roleName) return RoleRoutes.LOGIN;

  switch (roleName.trim().toUpperCase()) {
    case 'COMPANY_MANAGER':
    case 'RESPONSABLE_ENTREPRISE':
      return RoleRoutes.COMPANY_MANAGER;

    case 'FIELD_AGENT':
    case 'AGENT_TERRAIN':
    case 'DISTRIBUTOR':
    case 'DISTRIBUTEUR':
      return RoleRoutes.FIELD_AGENT_CHANNEL;

    case 'RESPONSABLE_STOCK':
    case 'RESPONSABLE_PRODUIT_STOCK':
    case 'INVENTAIRE':
      return RoleRoutes.STOCK_MANAGER;

    case 'SUPER_ADMIN':
    case 'SUPERADMIN':
      return RoleRoutes.SUPER_ADMIN;

    default:
      return RoleRoutes.LOGIN;
  }
}
