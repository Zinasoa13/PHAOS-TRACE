import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service';
import { RolesService } from '../roles/roles.service';
import { SessionsService } from '../sessions/sessions.service';
import { JwtPayload } from './token.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly rolesService: RolesService,
    private readonly sessionsService: SessionsService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>(
        'jwt.accessSecret',
        'phaos_access_secret_token_secure_key_2026_trace',
      ),
      algorithms: ['HS256'],
    });
  }

  async validate(payload: JwtPayload) {
    if (payload.jti && await this.sessionsService.isAccessTokenRevoked(payload.jti)) {
      throw new UnauthorizedException('Jeton JWT révoqué.');
    }
    const userId = payload.sub || payload.id;
    if (!userId) {
      throw new UnauthorizedException('Jeton JWT invalide : identifiant utilisateur manquant.');
    }

    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new UnauthorizedException('Utilisateur introuvable.');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Ce compte utilisateur a été désactivé.');
    }

    if (user.isSuspended) {
      throw new UnauthorizedException('Ce compte utilisateur a été suspendu.');
    }

    const permissions = await this.rolesService.getRolePermissions(user.roleId);

    // Injection de l'utilisateur complet avec ses permissions et son payload JWT
    return {
      ...user,
      permissions,
      tokenPayload: payload,
    };
  }
}
