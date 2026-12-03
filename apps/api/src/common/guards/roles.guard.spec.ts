import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { RoleName } from '../enums';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  function createContext(roleName: string, requiredRoles: string[]): ExecutionContext {
    jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key: string) => {
      if (key === ROLES_KEY) return requiredRoles;
      return undefined;
    });
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user: { role: { name: roleName } } }),
      }),
    } as unknown as ExecutionContext;
  }

  it('autorise AGENT_TERRAIN (alias FIELD_AGENT) sur une route FIELD_AGENT', () => {
    const ctx = createContext('AGENT_TERRAIN', [RoleName.FIELD_AGENT]);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('autorise RESPONSABLE_ENTREPRISE (alias COMPANY_MANAGER) sur une route COMPANY_MANAGER', () => {
    const ctx = createContext('RESPONSABLE_ENTREPRISE', [RoleName.COMPANY_MANAGER]);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('refuse COMPANY_MANAGER sur une route réservée aux mouvements terrain', () => {
    const ctx = createContext(RoleName.COMPANY_MANAGER, [
      RoleName.SUPER_ADMIN,
      RoleName.STOCK_MANAGER,
      RoleName.FIELD_AGENT,
    ]);
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });
});
