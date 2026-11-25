import { Controller, Post, Get, Body, Req, UseGuards, HttpCode, HttpStatus, ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { ChannelService } from '../../../common/services/channel.service';
import { UserChannel } from '../../../common/enums/user-channel.enum';
import { Public } from '../../../common/decorators/public.decorator';

@Controller('api/v1/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly channelService: ChannelService,
  ) {}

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
      data: result,
    };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshTokenDto, @Req() req: Request) {
    const ipAddress = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    const result = await this.authService.refresh(dto.refreshToken, ipAddress, userAgent);
    return {
      success: true,
      message: 'Jeton renouvelé avec succès.',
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
    const result = await this.authService.logout(dto.refreshToken, user.id, ipAddress, userAgent);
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
}


