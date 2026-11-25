// ============================================================================
// ÉNUMÉRATIONS DES RÔLES ET ORGANISATIONS
// ============================================================================

export enum RoleName {
  SUPERADMIN = 'SUPERADMIN',
  SUPER_ADMIN = 'SUPER_ADMIN',
  RESPONSABLE_ENTREPRISE = 'RESPONSABLE_ENTREPRISE',
  COMPANY_MANAGER = 'COMPANY_MANAGER',
  RESPONSABLE_STOCK = 'RESPONSABLE_STOCK',
  STOCK_MANAGER = 'STOCK_MANAGER',
  AGENT_TERRAIN = 'AGENT_TERRAIN',
  FIELD_AGENT = 'FIELD_AGENT',
  MINISTRY = 'MINISTRY',
  DONOR = 'DONOR',
}

export enum SystemRole {
  SUPERADMIN = 'SUPERADMIN',
  RESPONSABLE_ENTREPRISE = 'RESPONSABLE_ENTREPRISE',
  RESPONSABLE_STOCK = 'RESPONSABLE_STOCK',
  AGENT_TERRAIN = 'AGENT_TERRAIN',
  MINISTRY = 'MINISTRY',
  DONOR = 'DONOR',
}

export enum AgentType {
  INTERNAL = 'INTERNAL',
  RESELLER = 'RESELLER',
  DISTRIBUTOR = 'DISTRIBUTOR',
}

export enum OrganizationType {
  PHAOS = 'PHAOS',
  COMPANY = 'COMPANY',
  MINISTRY = 'MINISTRY',
  DONOR = 'DONOR',
  RESELLER = 'RESELLER',
  DISTRIBUTOR = 'DISTRIBUTOR',
}

// ============================================================================
// MODÈLES UTILISATEUR (FRANÇAIS & ANGLAIS)
// ============================================================================

/**
 * Interface normalisée selon le diagramme de classes et la tâche 1.1
 */
export interface Utilisateur {
  id: string;
  nom_utilisateur: string;
  email: string;
  mot_de_passe_hash?: string;
  role: RoleName | SystemRole | string;
  sous_role?: string;
  dolibarr_tiers_id?: string | null;
  est_actif: boolean;
  date_creation: string | Date;
  // Aliases optionnels
  username?: string;
  isActive?: boolean;
}

/**
 * Interface étendue pour la compatibilité avec le backend NestJS
 */
export interface User extends Utilisateur {
  username: string;
  passwordHash?: string;
  firstName?: string;
  lastName?: string;
  phoneNumber?: string;
  isActive: boolean;
  isSuspended?: boolean;
  agentType?: AgentType;
  roleId: string;
  subRole?: string;
  dolibarrTiersId?: string | null;
  organizationId?: string;
  lastLoginAt?: string | Date;
  createdAt: string | Date;
  updatedAt?: string | Date;
}

// ============================================================================
// DTOS UTILISATEURS
// ============================================================================

export interface CreateUserPayload {
  nom_utilisateur?: string;
  username?: string;
  email: string;
  mot_de_passe?: string;
  password?: string;
  firstName?: string;
  lastName?: string;
  phoneNumber?: string;
  roleId?: string;
  role?: RoleName | string;
  sous_role?: string;
  subRole?: string;
  dolibarr_tiers_id?: string;
  dolibarrTiersId?: string;
  organizationId?: string;
  agentType?: AgentType;
}

export interface UpdateUserPayload {
  email?: string;
  firstName?: string;
  lastName?: string;
  phoneNumber?: string;
  roleId?: string;
  subRole?: string;
  sous_role?: string;
  dolibarrTiersId?: string;
  dolibarr_tiers_id?: string;
  organizationId?: string;
  agentType?: AgentType;
  isActive?: boolean;
  est_actif?: boolean;
  isSuspended?: boolean;
}

// ============================================================================
// HELPERS
// ============================================================================

export function getRoleLabel(role: RoleName | SystemRole | string): string {
  switch (role) {
    case RoleName.SUPERADMIN:
    case RoleName.SUPER_ADMIN:
      return 'Super Administrateur';
    case RoleName.RESPONSABLE_ENTREPRISE:
    case RoleName.COMPANY_MANAGER:
      return "Responsable d'Entreprise";
    case RoleName.RESPONSABLE_STOCK:
    case RoleName.STOCK_MANAGER:
      return 'Responsable Produit / Stock';
    case RoleName.AGENT_TERRAIN:
    case RoleName.FIELD_AGENT:
      return 'Agent Terrain';
    case RoleName.MINISTRY:
      return 'Ministère / Régulateur';
    case RoleName.DONOR:
      return 'Bailleur de Fonds';
    default:
      return String(role);
  }
}

export function isUserActive(user: Partial<User | Utilisateur>): boolean {
  if (user.est_actif !== undefined) return user.est_actif;
  if (user.isActive !== undefined) return user.isActive;
  return true;
}

// ============================================================================
// PRODUITS
// ============================================================================

export interface Product {
  id: string;
  sku: string;
  name: string;
  createdAt: string;
}
