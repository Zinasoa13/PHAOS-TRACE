import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as crypto from 'crypto';
import { UserSession } from './entities/user-session.entity';
import { RedisService } from '../../../infrastructure/redis/redis.service';

@Injectable()
export class SessionsService {
  constructor(
    @InjectRepository(UserSession)
    private readonly sessionRepository: Repository<UserSession>,
    private readonly redisService: RedisService,
  ) {}

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  async createSession(
    userId: string,
    refreshToken: string,
    expiresAt: Date,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<UserSession> {
    const refreshTokenHash = this.hashToken(refreshToken);

    const session = this.sessionRepository.create({
      userId,
      refreshTokenHash,
      ipAddress,
      userAgent,
      isRevoked: false,
      expiresAt,
    });

    const savedSession = await this.sessionRepository.save(session);

    // Stockage dans Redis pour vérification ultra-rapide et gestion de l'expiration
    const ttlSeconds = Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
    await this.redisService.storeUserSession(userId, savedSession.id, ttlSeconds);

    return savedSession;
  }

  async validateSession(userId: string, refreshToken: string): Promise<UserSession> {
    const refreshTokenHash = this.hashToken(refreshToken);

    const session = await this.sessionRepository.findOne({
      where: {
        userId,
        refreshTokenHash,
        isRevoked: false,
      },
      relations: {
        user: {
          role: true,
          organization: true,
        },
      },
    });

    if (!session) {
      throw new UnauthorizedException('Session invalide ou jeton révoqué.');
    }

    if (new Date() > session.expiresAt) {
      session.isRevoked = true;
      await this.sessionRepository.save(session);
      throw new UnauthorizedException('Session expirée.');
    }

    // Vérification Redis
    const isRevokedInRedis = await this.redisService.isTokenRevoked(session.id);
    if (isRevokedInRedis) {
      session.isRevoked = true;
      await this.sessionRepository.save(session);
      throw new UnauthorizedException('Cette session a été révoquée.');
    }

    return session;
  }

  async revokeSession(sessionId: string): Promise<void> {
    const session = await this.sessionRepository.findOne({ where: { id: sessionId } });
    if (session) {
      session.isRevoked = true;
      await this.sessionRepository.save(session);

      const remainingTtl = Math.max(
        60,
        Math.floor((session.expiresAt.getTime() - Date.now()) / 1000),
      );
      await this.redisService.revokeToken(sessionId, remainingTtl);
      await this.redisService.removeUserSession(session.userId, sessionId);
    }
  }

  async revokeAccessToken(tokenId: string, expiresAtEpochSeconds: number): Promise<void> {
    const ttlSeconds = Math.max(1, expiresAtEpochSeconds - Math.floor(Date.now() / 1000));
    await this.redisService.revokeToken(tokenId, ttlSeconds);
  }

  async isAccessTokenRevoked(tokenId: string): Promise<boolean> {
    return this.redisService.isTokenRevoked(tokenId);
  }

  async revokeAllUserSessions(userId: string): Promise<void> {
    await this.sessionRepository.update({ userId, isRevoked: false }, { isRevoked: true });
    const sessionIds = await this.redisService.getUserSessions(userId);
    for (const sid of sessionIds) {
      await this.redisService.revokeToken(sid, 7 * 24 * 3600);
      await this.redisService.removeUserSession(userId, sid);
    }
  }
}
