import { Module, Global } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ChannelService } from './services/channel.service';
import { ChannelGuard } from './guards/channel.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

@Global()
@Module({
  providers: [
    JwtAuthGuard,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    ChannelService,
    ChannelGuard,
    {
      provide: APP_GUARD,
      useClass: ChannelGuard,
    },
  ],
  exports: [ChannelService, ChannelGuard],
})
export class CommonModule {}
