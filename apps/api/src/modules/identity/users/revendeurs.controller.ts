import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { RoleName } from '../../../common/enums';
import { User } from './entities/user.entity';
import { serialiserUtilisateur } from './serializers/utilisateur.serializer';
import { UpdateRevendeurDto } from './dto/update-revendeur.dto';
import { UsersService } from './users.service';

@Controller('api/v1/revendeurs')
@UseGuards(JwtAuthGuard, RolesGuard)
export class RevendeursController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(RoleName.SUPERADMIN)
  async lister() {
    const revendeurs = await this.usersService.listerRevendeurs();
    return {
      success: true,
      data: revendeurs.map(serialiserUtilisateur),
    };
  }

  @Patch(':id')
  @Roles(RoleName.SUPERADMIN)
  async modifier(
    @Param('id') id: string,
    @Body() dto: UpdateRevendeurDto,
    @CurrentUser() user: User,
  ) {
    const revendeur = await this.usersService.modifierRevendeur(
      id,
      dto,
      user.id,
    );
    return {
      success: true,
      message: 'Revendeur mis à jour avec succès.',
      data: serialiserUtilisateur(revendeur),
    };
  }
}
