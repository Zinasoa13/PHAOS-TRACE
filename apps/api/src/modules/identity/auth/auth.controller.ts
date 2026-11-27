import { Controller, Post, Get, Body, Req, UseGuards, HttpCode, HttpStatus, ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { CreateUserByAdminDto } from '../users/dto/create-user-by-admin.dto';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { ChannelService } from '../../../common/services/channel.service';
import { UserChannel } from '../../../common/enums/user-channel.enum';
import { Public } from '../../../common/decorators/public.decorator';
import { RoleName } from '../../../common/enums';

@Controller('api/v1/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly channelService: ChannelService,
    private readonly usersService: UsersService,
  ) {}

  /**
   * POST /api/v1/auth/login
   * Authentification et retour des jetons JWT (access_token, refresh_token) et du profil utilisateur.
   */
  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    const ipAddress = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    const rawHeader = req.headers['x-channel'];
    // Reject multiple header values
    if (Array.isArray(rawHeader)) {
      throw new ForbiddenException('Multiple x-channel headers are not allowed.');
    }
    const channelHeader = typeof rawHeader === 'string' ? rawHeader : undefined;
    const channel: UserChannel = this.channelService.parseHeader(channelHeader);
    const result = await this.authService.login(dto, channel, ipAddress, userAgent);
    return {
      success: true,
      message: 'Authentification réussie.',
      access_token: result.accessToken,
      accessToken: result.accessToken,
      refresh_token: result.refreshToken,
      refreshToken: result.refreshToken,
      user: result.user,
      profil: result.user,
      data: result,
    };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshTokenDto, @Req() req: Request) {
    const ipAddress = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    const rawHeader = req.headers['x-channel'];
    if (Array.isArray(rawHeader)) {
      throw new ForbiddenException('Multiple x-channel headers are not allowed.');
    }
    const channel = this.channelService.parseHeader(typeof rawHeader === 'string' ? rawHeader : undefined);
    const result = await this.authService.refresh(dto.refreshToken, ipAddress, userAgent, channel);
    return {
      success: true,
      message: 'Jeton renouvelé avec succès.',
      access_token: result.accessToken,
      accessToken: result.accessToken,
      refresh_token: result.refreshToken,
      refreshToken: result.refreshToken,
      data: result,
    };
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async logout(
    @Body() dto: RefreshTokenDto,
    @CurrentUser() user: User,
    @Req() req: Request,
  ) {
    const ipAddress = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    const jwtPayload = (user as User & { tokenPayload?: { jti?: string; exp?: number } }).tokenPayload;
    const result = await this.authService.logout(
      dto.refreshToken,
      user.id,
      ipAddress,
      userAgent,
      jwtPayload?.jti,
      jwtPayload?.exp,
    );
    return {
      success: true,
      ...result,
    };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async getMe(@CurrentUser() user: User) {
    const profile = await this.authService.getMe(user.id);
    return {
      success: true,
      data: profile,
    };
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @Body() dto: ChangePasswordDto,
    @CurrentUser() user: User,
    @Req() req: Request,
  ) {
    const ipAddress = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    const result = await this.authService.changePassword(user.id, dto, ipAddress, userAgent);
    return {
      success: true,
      ...result,
    };
  }

  /**
   * POST /api/v1/auth/users
   * Réservé au Superadmin — crée un compte utilisateur avec un mot de passe
   * temporaire auto-généré, retourné une seule fois dans la réponse 201.
   */
  @Post('users')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  async createUser(
    @Body() dto: CreateUserByAdminDto,
    @CurrentUser() user: User,
  ) {
    const result = await this.usersService.createByAdmin(dto, user.id);
    return {
      success: true,
      message: 'Compte utilisateur créé avec succès.',
      data: {
        utilisateur: result.utilisateur,
        mot_de_passe_temporaire: result.motDePasseTemporaire,
      },
    };
  }
}
