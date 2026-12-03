import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY, SUB_ROLES_KEY } from '../decorators/roles.decorator';
import { RoleName } from '../enums';

const ROLE_ALIASES: Record<string, string> = {
  RESPONSABLE_ENTREPRISE: RoleName.COMPANY_MANAGER,
  AGENT_TERRAIN: RoleName.FIELD_AGENT,
  RESPONSABLE_STOCK: RoleName.STOCK_MANAGER,
  SUPERADMIN: RoleName.SUPER_ADMIN,
};

function normaliserRole(roleName?: string): string | undefined {
  if (!roleName) return undefined;
  const upper = roleName.trim().toUpperCase();
  return ROLE_ALIASES[upper] || upper;
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<(RoleName | string)[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const requiredSubRoles = this.reflector.getAllAndOverride<string[]>(SUB_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if ((!requiredRoles || requiredRoles.length === 0) && (!requiredSubRoles || requiredSubRoles.length === 0)) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();
    if (!user || !user.role) {
      throw new ForbiddenException('Accès refusé : rôle non assigné.');
    }

    const rawRoleName = typeof user.role === 'string' ? user.role : user.role?.name;
    const userRoleName = normaliserRole(rawRoleName);

    // Le SUPER_ADMIN a tous les droits
    if (userRoleName === RoleName.SUPER_ADMIN) {
      return true;
    }

    // Vérification du rôle requis
    if (requiredRoles && requiredRoles.length > 0) {
      const normalizedRequired = requiredRoles.map((r) => normaliserRole(String(r)));
      const hasRole = Boolean(userRoleName && normalizedRequired.includes(userRoleName));
      if (!hasRole) {
        throw new ForbiddenException(
          `Accès refusé : votre rôle (${rawRoleName}) ne dispose pas des privilèges nécessaires.`,
        );
      }
    }

    // Vérification du sous-rôle requis (si applicable)
    if (requiredSubRoles && requiredSubRoles.length > 0) {
      const userSubRole = user.subRole || user.sous_role;
      const hasSubRole = userSubRole && requiredSubRoles.includes(userSubRole);
      if (!hasSubRole) {
        throw new ForbiddenException(
          `Accès refusé : votre sous-rôle (${userSubRole || 'aucun'}) ne dispose pas des privilèges nécessaires.`,
        );
      }
    }

    return true;
  }
}
