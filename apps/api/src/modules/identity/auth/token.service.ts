import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { User } from '../users/entities/user.entity';

export interface JwtPayload {
  sub: string;
  id: string;
  jti?: string;
  exp?: number;
  username: string;
  email: string;
  role: string;
  subRole?: string;
  sous_role?: string;
  dolibarrTiersId?: string;
  dolibarr_tiers_id?: string;
  organizationId?: string;
  organization?: {
    id: string;
    name: string;
    code?: string;
    type?: string;
  } | null;
  permissions: string[];
}

export interface RefreshTokenPayload {
  sub: string;
  jti: string;
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async generateAccessToken(user: User, permissions: string[]): Promise<string> {
    const roleName = user.role?.name || (user as any).roleName || 'UNKNOWN';
    const payload: JwtPayload = {
      sub: user.id,
      id: user.id,
      jti: crypto.randomUUID(),
      username: user.username,
      email: user.email,
      role: roleName,
      subRole: user.subRole,
      sous_role: user.subRole,
      dolibarrTiersId: user.dolibarrTiersId,
      dolibarr_tiers_id: user.dolibarrTiersId,
      organizationId: user.organizationId,
      organization: user.organization
        ? {
            id: user.organization.id,
            name: user.organization.name,
            code: user.organization.code,
            type: user.organization.type,
          }
        : null,
      permissions,
    };

    const secret = this.configService.get<string>(
      'jwt.accessSecret',
      'phaos_access_secret_token_secure_key_2026_trace',
    );
    const expiresIn = this.configService.get<string>('jwt.accessExpiresIn', '15m');

    return this.jwtService.signAsync(payload as any, {
      secret,
      algorithm: 'HS256',
      expiresIn: expiresIn as any,
    });
  }

  async generateRefreshToken(userId: string): Promise<{ token: string; expiresAt: Date }> {
    const jti = crypto.randomUUID();
    const payload: RefreshTokenPayload = {
      sub: userId,
      jti,
    };

    const secret = this.configService.get<string>(
      'jwt.refreshSecret',
      'phaos_refresh_secret_token_secure_key_2026_trace',
    );
    const expiresIn = this.configService.get<string>('jwt.refreshExpiresIn', '7d');

    const token = await this.jwtService.signAsync(payload as any, {
      secret,
      algorithm: 'HS256',
      expiresIn: expiresIn as any,
    });

    // Calcul de la date d'expiration (7 jours par défaut)
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    return { token, expiresAt };
  }

  async verifyRefreshToken(token: string): Promise<RefreshTokenPayload> {
    try {
      const secret = this.configService.get<string>(
        'jwt.refreshSecret',
        'phaos_refresh_secret_token_secure_key_2026_trace',
      );
      return await this.jwtService.verifyAsync<RefreshTokenPayload>(token, {
        secret,
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('Refresh token invalide ou expiré.');
    }
  }
}
