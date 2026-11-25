import { Injectable, UnauthorizedException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { RolesService } from '../roles/roles.service';
import { PasswordHasherService } from '../../../infrastructure/security/password-hasher.service';
import { TokenService } from './token.service';
import { SessionsService } from '../sessions/sessions.service';
import { AuditService } from '../../audit/audit.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { AuditAction } from '../../../common/enums';
import { User } from '../users/entities/user.entity';
import { ChannelService } from '../../../common/services/channel.service';
import { UserChannel } from '../../../common/enums/user-channel.enum';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly rolesService: RolesService,
    private readonly passwordHasher: PasswordHasherService,
    private readonly tokenService: TokenService,
    private readonly sessionsService: SessionsService,
    private readonly auditService: AuditService,
    private readonly channelService: ChannelService,
  ) {}

  // NOTE: the controller will pass the parsed channel value
  async login(dto: LoginDto, channel: UserChannel, ipAddress?: string, userAgent?: string) {
    const user = await this.usersService.findByUsername(dto.username);

    if (!user) {
      await this.auditService.log({
        action: AuditAction.LOGIN_FAILED,
        entity: 'User',
        ipAddress,
        userAgent,
        details: { username: dto.username, reason: 'Utilisateur inconnu' },
      });
      throw new UnauthorizedException('Identifiants incorrects.');
    }

    // Channel validation according to role matrix
    this.channelService.ensureUserChannel(user, channel);

    const isMatch = await this.passwordHasher.compare(user.passwordHash, dto.password);
    if (!isMatch) {
      await this.auditService.log({
        userId: user.id,
        action: AuditAction.LOGIN_FAILED,
        entity: 'User',
        entityId: user.id,
        organizationId: user.organizationId,
        ipAddress,
        userAgent,
        details: { username: dto.username, reason: 'Mot de passe erroné' },
      });
      throw new UnauthorizedException('Identifiants incorrects.');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Ce compte utilisateur a été désactivé.');
    }

    if (user.isSuspended) {
      throw new UnauthorizedException('Ce compte utilisateur a été suspendu.');
    }

    const permissions = await this.rolesService.getRolePermissions(user.roleId);

    const accessToken = await this.tokenService.generateAccessToken(user, permissions);
    const { token: refreshToken, expiresAt } = await this.tokenService.generateRefreshToken(user.id);

    const session = await this.sessionsService.createSession(
      user.id,
      refreshToken,
      expiresAt,
      ipAddress,
      userAgent,
    );

    await this.usersService.updateLastLogin(user.id);

    await this.auditService.log({
      userId: user.id,
      action: AuditAction.LOGIN_SUCCESS,
      entity: 'User',
      entityId: user.id,
      organizationId: user.organizationId,
      ipAddress,
      userAgent,
      details: { sessionId: session.id },
    });

    return { accessToken, refreshToken, user: this.sanitizeUser(user, permissions) };
  }

  async refresh(refreshToken: string, ipAddress?: string, userAgent?: string) {
    const payload = await this.tokenService.verifyRefreshToken(refreshToken);
    const session = await this.sessionsService.validateSession(payload.sub, refreshToken);
    const user = await this.usersService.findById(session.userId);
    await this.sessionsService.revokeSession(session.id);
    const permissions = await this.rolesService.getRolePermissions(user.roleId);
    const newAccessToken = await this.tokenService.generateAccessToken(user, permissions);
    const { token: newRefreshToken, expiresAt } = await this.tokenService.generateRefreshToken(user.id);
    await this.sessionsService.createSession(user.id, newRefreshToken, expiresAt, ipAddress, userAgent);
    return { accessToken: newAccessToken, refreshToken: newRefreshToken };
  }

  async logout(refreshToken: string, userId: string, ipAddress?: string, userAgent?: string) {
    try {
      const session = await this.sessionsService.validateSession(userId, refreshToken);
      await this.sessionsService.revokeSession(session.id);
    } catch {}
    await this.auditService.log({
      userId,
      action: AuditAction.LOGOUT,
      entity: 'User',
      entityId: userId,
      ipAddress,
      userAgent,
    });
    return { message: 'Déconnexion effectuée avec succès.' };
  }

  async changePassword(userId: string, dto: ChangePasswordDto, ipAddress?: string, userAgent?: string) {
    const user = await this.usersService.findById(userId);
    const isMatch = await this.passwordHasher.compare(user.passwordHash, dto.oldPassword);
    if (!isMatch) {
      throw new BadRequestException('Le mot de passe actuel est incorrect.');
    }
    const newPasswordHash = await this.passwordHasher.hash(dto.newPassword);
    await this.usersService.updatePassword(userId, newPasswordHash);
    await this.sessionsService.revokeAllUserSessions(userId);
    await this.auditService.log({
      userId,
      action: AuditAction.PASSWORD_CHANGE,
      entity: 'User',
      entityId: userId,
      organizationId: user.organizationId,
      ipAddress,
      userAgent,
    });
    return { message: 'Mot de passe modifié avec succès. Veuillez vous reconnecter.' };
  }

  async getMe(userId: string) {
    const user = await this.usersService.findById(userId);
    const permissions = await this.rolesService.getRolePermissions(user.roleId);
    return this.sanitizeUser(user, permissions);
  }

  private sanitizeUser(user: User, permissions: string[]) {
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phoneNumber: user.phoneNumber,
      agentType: user.agentType,
      role: { id: user.role.id, name: user.role.name, label: user.role.label },
      organization: user.organization
        ? { id: user.organization.id, name: user.organization.name, code: user.organization.code, type: user.organization.type }
        : null,
      permissions,
      lastLoginAt: user.lastLoginAt,
    };
  }
}
