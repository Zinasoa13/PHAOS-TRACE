export const RoleRoutes = {
  LOGIN: 'Login',
  FIELD_AGENT_CHANNEL: 'CanalTerrain', // choix entre Distribution et Transfert
  DISTRIBUTOR: 'Distributeur',
  COMPANY_MANAGER: 'ResponsableEntrepriseLookup',
  STOCK_MANAGER: 'Inventaire',
  SUPER_ADMIN: 'Inventaire',
} as const;

export function getRoleInitialRoute(roleName?: string): string {
  if (!roleName) return RoleRoutes.LOGIN;

  switch (roleName.toUpperCase()) {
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