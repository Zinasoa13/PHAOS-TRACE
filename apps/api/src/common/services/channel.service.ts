import { Injectable, ForbiddenException } from '@nestjs/common';
import { UserChannel } from '../enums/user-channel.enum';
import { RoleName } from '../enums';
import { User } from '../../modules/identity/users/entities/user.entity';

@Injectable()
export class ChannelService {
  /**
   * Parse and normalise the `x-channel` header.
   * Throws ForbiddenException if missing or invalid.
   */
  parseHeader(value: string | undefined): UserChannel {
    if (!value) {
      throw new ForbiddenException('Header x-channel manquant.');
    }
    const normalized = value.trim().toUpperCase();
    if (normalized === UserChannel.WEB) return UserChannel.WEB;
    if (normalized === UserChannel.MOBILE) return UserChannel.MOBILE;
    throw new ForbiddenException('Valeur de x-channel invalide.');
  }

  /** Default channel matrix per role (as defined in the specification). */
  isChannelAllowedForRole(role: RoleName, channel: UserChannel): boolean {
    switch (role) {
      case RoleName.FIELD_AGENT:
        return channel === UserChannel.MOBILE;
      case RoleName.COMPANY_MANAGER:
        return channel === UserChannel.WEB || channel === UserChannel.MOBILE;
      case RoleName.SUPER_ADMIN:
      case RoleName.STOCK_MANAGER:
      case RoleName.MINISTRY:
      case RoleName.DONOR:
        return channel === UserChannel.WEB;
      default:
        return false;
    }
  }

  /** Verify that a given user may access the supplied channel. */
  ensureUserChannel(user: User, channel: UserChannel) {
    if (!this.isChannelAllowedForRole(user.role.name, channel)) {
      throw new ForbiddenException(
        `Accès refusé : le rôle ${user.role.name} n'est pas autorisé sur le canal ${channel}.`,
      );
    }
  }
}
