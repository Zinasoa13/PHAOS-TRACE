export enum RoleName {
  SUPER_ADMIN = 'SUPER_ADMIN',
  COMPANY_MANAGER = 'COMPANY_MANAGER',
  STOCK_MANAGER = 'STOCK_MANAGER',
  FIELD_AGENT = 'FIELD_AGENT',
  MINISTRY = 'MINISTRY',
  DONOR = 'DONOR',
}

/**
 * Alias français des rôles (pour la compatibilité avec les spécifications PHAOS TRACE Tâche 1.1).
 * Ne pas utiliser directement dans les guards NestJS — utiliser RoleName.
 */
export enum SystemRole {
  SUPERADMIN = 'SUPER_ADMIN',
  RESPONSABLE_ENTREPRISE = 'COMPANY_MANAGER',
  RESPONSABLE_STOCK = 'STOCK_MANAGER',
  AGENT_TERRAIN = 'FIELD_AGENT',
  REVENDEUR = 'REVENDEUR',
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

/**
 * Circuit de validation des comptes institutionnels (Ministère / Bailleur).
 *
 * Le statut est porté par le profil de l'organisation (champ jsonb `metadata`)
 * afin de ne pas nécessiter de migration de schéma.
 */
export enum StatutValidationCompte {
  EN_ATTENTE = 'EN_ATTENTE',
  VALIDE = 'VALIDE',
  REJETE = 'REJETE',
}

export enum SubscriptionStatus {
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
  SUSPENDED = 'SUSPENDED',
  CANCELLED = 'CANCELLED',
}

export enum AuditAction {
  USER_CREATE = 'USER_CREATE',
  USER_UPDATE = 'USER_UPDATE',
  USER_STATUS_CHANGE = 'USER_STATUS_CHANGE',
  ROLE_ASSIGN = 'ROLE_ASSIGN',
  ORGANIZATION_CREATE = 'ORGANIZATION_CREATE',
  ORGANIZATION_UPDATE = 'ORGANIZATION_UPDATE',
  SUBSCRIPTION_CREATE = 'SUBSCRIPTION_CREATE',
  SUBSCRIPTION_RENEW = 'SUBSCRIPTION_RENEW',
  SUBSCRIPTION_STATUS_CHANGE = 'SUBSCRIPTION_STATUS_CHANGE',
  LOGIN_SUCCESS = 'LOGIN_SUCCESS',
  LOGIN_FAILED = 'LOGIN_FAILED',
  LOGOUT = 'LOGOUT',
  PASSWORD_CHANGE = 'PASSWORD_CHANGE',
  PERMISSION_UPDATE = 'PERMISSION_UPDATE',
}
