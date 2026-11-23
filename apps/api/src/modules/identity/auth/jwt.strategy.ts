import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service';
import { RolesService } from '../roles/roles.service';
import { JwtPayload } from './token.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly rolesService: RolesService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>(
        'jwt.accessSecret',
        'phaos_access_secret_token_secure_key_2026_trace',
      ),
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.usersService.findById(payload.sub);

    if (!user) {
      throw new UnauthorizedException('Utilisateur introuvable.');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Compte utilisateur désactivé.');
    }

    if (user.isSuspended) {
      throw new UnauthorizedException('Compte utilisateur suspendu.');
    }

    const permissions = await this.rolesService.getRolePermissions(user.roleId);

    // Injection de l'utilisateur complet avec ses permissions
    return {
      ...user,
      permissions,
    };
  }
}
