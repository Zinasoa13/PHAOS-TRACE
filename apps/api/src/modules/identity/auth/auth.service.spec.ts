import { UnauthorizedException } from '@nestjs/common';

jest.mock('../users/users.service', () => ({ UsersService: class UsersService {} }));
jest.mock('../roles/roles.service', () => ({ RolesService: class RolesService {} }));
jest.mock('../../../infrastructure/security/password-hasher.service', () => ({ PasswordHasherService: class PasswordHasherService {} }));
jest.mock('./token.service', () => ({ TokenService: class TokenService {} }));
jest.mock('../sessions/sessions.service', () => ({ SessionsService: class SessionsService {} }));
jest.mock('../../audit/audit.service', () => ({ AuditService: class AuditService {} }));
jest.mock('../../../common/services/channel.service', () => ({ ChannelService: class ChannelService {} }));

import { AuthService } from './auth.service';

describe('AuthService.logout', () => {
  const sessions = {
    validateSession: jest.fn(),
    revokeSession: jest.fn(),
    revokeAccessToken: jest.fn(),
  };
  const auditService = { log: jest.fn() };
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      sessions as any,
      auditService as any,
      {} as any,
    );
    sessions.validateSession.mockResolvedValue({ id: 'session-id' });
    sessions.revokeSession.mockResolvedValue(undefined);
    sessions.revokeAccessToken.mockResolvedValue(undefined);
    auditService.log.mockResolvedValue(undefined);
  });

  it('révoque la session refresh et le JWT d’accès avant de confirmer le logout', async () => {
    await expect(service.logout('refresh-token', 'user-id', '127.0.0.1', 'agent', 'access-jti', 2000))
      .resolves.toEqual({ message: 'Déconnexion effectuée avec succès.' });

    expect(sessions.validateSession).toHaveBeenCalledWith('user-id', 'refresh-token');
    expect(sessions.revokeSession).toHaveBeenCalledWith('session-id');
    expect(sessions.revokeAccessToken).toHaveBeenCalledWith('access-jti', 2000);
    expect(auditService.log).toHaveBeenCalledTimes(1);
  });

  it('reste idempotent pour une session déjà invalide mais révoque le JWT authentifié', async () => {
    sessions.validateSession.mockRejectedValue(new UnauthorizedException('Session invalide.'));

    await service.logout('refresh-token-invalide', 'user-id', undefined, undefined, 'access-jti', 2000);

    expect(sessions.revokeSession).not.toHaveBeenCalled();
    expect(sessions.revokeAccessToken).toHaveBeenCalledWith('access-jti', 2000);
    expect(auditService.log).toHaveBeenCalledTimes(1);
  });

  it('ne masque pas une panne lors de la révocation', async () => {
    sessions.revokeSession.mockRejectedValue(new Error('Redis indisponible'));

    await expect(service.logout('refresh-token', 'user-id', undefined, undefined, 'access-jti', 2000))
      .rejects.toThrow('Redis indisponible');

    expect(sessions.revokeAccessToken).toHaveBeenCalledWith('access-jti', 2000);
    expect(auditService.log).not.toHaveBeenCalled();
  });
});
