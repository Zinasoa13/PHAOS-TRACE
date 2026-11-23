import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { User } from '../users/entities/user.entity';

export interface JwtPayload {
  sub: string;
  username: string;
  email: string;
  role: string;
  organizationId?: string;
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
    const payload: JwtPayload = {
      sub: user.id,
      username: user.username,
      email: user.email,
      role: user.role.name,
      organizationId: user.organizationId,
      permissions,
    };

    const secret = this.configService.get<string>(
      'jwt.accessSecret',
      'phaos_access_secret_token_secure_key_2026_trace',
    );
    const expiresIn = this.configService.get<string>('jwt.accessExpiresIn', '15m');

    return this.jwtService.signAsync(payload as any, {
      secret,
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
      return await this.jwtService.verifyAsync<RefreshTokenPayload>(token, { secret });
    } catch {
      throw new UnauthorizedException('Refresh token invalide ou expiré.');
    }
  }
}
