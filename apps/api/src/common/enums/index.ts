export enum RoleName {
  SUPERADMIN = 'SUPERADMIN',
  RESPONSABLE_ENTREPRISE = 'RESPONSABLE_ENTREPRISE',
  RESPONSABLE_STOCK = 'RESPONSABLE_STOCK',
  AGENT_TERRAIN = 'AGENT_TERRAIN',
  MINISTERE = 'MINISTERE',
  BAILLEUR = 'BAILLEUR',
  REVENDEUR = 'REVENDEUR',
  /** @deprecated Compatibilité des anciens clients. */
  SUPER_ADMIN = 'SUPER_ADMIN',
  /** @deprecated Compatibilité des anciens clients. */
  COMPANY_MANAGER = 'COMPANY_MANAGER',
  /** @deprecated Compatibilité des anciens clients. */
  STOCK_MANAGER = 'STOCK_MANAGER',
  /** @deprecated Compatibilité des anciens clients. */
  FIELD_AGENT = 'FIELD_AGENT',
  /** @deprecated Compatibilité des anciens clients. */
  MINISTRY = 'MINISTRY',
  /** @deprecated Compatibilité des anciens clients. */
  DONOR = 'DONOR',
}

/**
 * Alias français des rôles (pour la compatibilité avec les spécifications PHAOS TRACE Tâche 1.1).
 * Ne pas utiliser directement dans les guards NestJS — utiliser RoleName.
 */
export enum SystemRole {
  SUPERADMIN = 'SUPERADMIN',
  RESPONSABLE_ENTREPRISE = 'RESPONSABLE_ENTREPRISE',
  RESPONSABLE_STOCK = 'RESPONSABLE_STOCK',
  AGENT_TERRAIN = 'AGENT_TERRAIN',
  REVENDEUR = 'REVENDEUR',
  MINISTERE = 'MINISTERE',
  BAILLEUR = 'BAILLEUR',
}

export enum AgentType {
  INTERNE = 'INTERNE',
  REVENDEUR = 'REVENDEUR',
  DISTRIBUTEUR = 'DISTRIBUTEUR',
  /** @deprecated Compatibilité. */
  INTERNAL = 'INTERNAL',
  /** @deprecated Compatibilité. */
  RESELLER = 'RESELLER',
  /** @deprecated Compatibilité. */
  DISTRIBUTOR = 'DISTRIBUTOR',
}

export enum OrganizationType {
  PHAOS = 'PHAOS',
  ENTREPRISE = 'ENTREPRISE',
  MINISTERE = 'MINISTERE',
  BAILLEUR = 'BAILLEUR',
  REVENDEUR = 'REVENDEUR',
  DISTRIBUTEUR = 'DISTRIBUTEUR',
  /** @deprecated Compatibilité. */
  COMPANY = 'COMPANY',
  /** @deprecated Compatibilité. */
  MINISTRY = 'MINISTRY',
  /** @deprecated Compatibilité. */
  DONOR = 'DONOR',
  /** @deprecated Compatibilité. */
  RESELLER = 'RESELLER',
  /** @deprecated Compatibilité. */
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
  ACTIF = 'ACTIF',
  EXPIREE = 'EXPIREE',
  SUSPENDU = 'SUSPENDU',
  ANNULEE = 'ANNULEE',
  /** @deprecated Compatibilité. */
  ACTIVE = 'ACTIVE',
  /** @deprecated Compatibilité. */
  EXPIRED = 'EXPIRED',
  /** @deprecated Compatibilité. */
  SUSPENDED = 'SUSPENDED',
  /** @deprecated Compatibilité. */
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
