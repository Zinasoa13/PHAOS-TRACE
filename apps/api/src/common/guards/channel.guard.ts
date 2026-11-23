import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CHANNELS_KEY } from '../decorators/channel.decorator';
import { ChannelService } from '../services/channel.service';
import { UserChannel } from '../enums/user-channel.enum';

@Injectable()
export class ChannelGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly channelService: ChannelService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const headerValue = request.headers['x-channel'];
    const channel: UserChannel = this.channelService.parseHeader(headerValue);

    // Explicit channel restriction via @RequireChannels decorator
    const required = this.reflector.getAllAndOverride<UserChannel[]>(CHANNELS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (required && required.length > 0) {
      if (!required.includes(channel)) {
        throw new ForbiddenException(`Accès refusé : canal ${channel} non autorisé pour cette route.`);
      }
      return true; // decorator overrides default role matrix
    }

    // If no user (e.g., login) we let the route handle its own checks
    const user = request.user;
    if (!user) {
      return true;
    }

    // Enforce default matrix based on role
    this.channelService.ensureUserChannel(user, channel);
    return true;
  }
}
