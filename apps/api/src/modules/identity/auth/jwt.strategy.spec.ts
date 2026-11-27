import { UnauthorizedException } from '@nestjs/common';
jest.mock('@nestjs/passport', () => ({
  PassportStrategy: () => class { constructor(_options: unknown) {} },
}));
import { JwtStrategy } from './jwt.strategy';

jest.mock('../users/users.service', () => ({ UsersService: class UsersService {} }));
jest.mock('../roles/roles.service', () => ({ RolesService: class RolesService {} }));
jest.mock('../sessions/sessions.service', () => ({ SessionsService: class SessionsService {} }));

describe('JwtStrategy', () => {
  it('refuse un JWT dont le jti a été révoqué au logout', async () => {
    const users = { findById: jest.fn() };
    const roles = { getRolePermissions: jest.fn() };
    const sessions = { isAccessTokenRevoked: jest.fn().mockResolvedValue(true) };
    const config = { get: jest.fn().mockReturnValue('test-secret') };
    const strategy = new JwtStrategy(config as any, users as any, roles as any, sessions as any);

    await expect(strategy.validate({ sub: 'user-id', jti: 'revoked-jti' } as any))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(users.findById).not.toHaveBeenCalled();
  });
});
