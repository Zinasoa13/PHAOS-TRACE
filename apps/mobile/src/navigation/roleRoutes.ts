/**
 * Routes Expo Router cibles par rôle.
 */
export const RoleRoutes = {
  LOGIN: '/LoginScreen',
  FIELD_AGENT_CHANNEL: '/canal',
  RESELLER_SALE: '/ventes/client-final',
  DISTRIBUTOR: '/canal',
  COMPANY_MANAGER: '/ResponsableEntrepriseLookupScreen',
  STOCK_MANAGER: '/activation-qr',
  SUPER_ADMIN: '/ResponsableEntrepriseLookupScreen',
} as const;

export type RoleRoute = (typeof RoleRoutes)[keyof typeof RoleRoutes];

export function estProfilRevendeur(
  roleName?: string | null,
  agentType?: string | null,
  subRole?: string | null,
): boolean {
  const r = (roleName || '').trim().toUpperCase();
  const a = (agentType || '').trim().toUpperCase();
  const s = (subRole || '').trim().toUpperCase();
  return r === 'REVENDEUR' || a === 'REVENDEUR' || s === 'REVENDEUR';
}

export function estAgentTerrainPhaos(
  roleName?: string | null,
  agentType?: string | null,
  subRole?: string | null,
): boolean {
  const r = (roleName || '').trim().toUpperCase();
  if (r === 'SUPER_ADMIN' || r === 'SUPERADMIN') return true;
  if (r !== 'FIELD_AGENT' && r !== 'AGENT_TERRAIN') return false;
  const a = (agentType || '').trim().toUpperCase();
  const s = (subRole || '').trim().toUpperCase();
  return a === 'INTERNAL' || s === 'PHAOS';
}

export function getRoleInitialRoute(
  roleName?: string | null,
  agentType?: string | null,
  subRole?: string | null,
): RoleRoute {
  if (!roleName) return RoleRoutes.LOGIN;
  if (estProfilRevendeur(roleName, agentType, subRole)) {
    return RoleRoutes.RESELLER_SALE;
  }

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
