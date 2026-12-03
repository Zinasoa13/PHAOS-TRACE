import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RoleName } from '../../../common/enums';
import { User } from './entities/user.entity';

@Controller('api/v1/users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @Roles(RoleName.SUPER_ADMIN)
  async create(@Body() dto: CreateUserDto, @CurrentUser() user: User) {
    const newUser = await this.usersService.create(dto, user.id);
    return {
      success: true,
      message: 'Compte utilisateur créé avec succès.',
      data: newUser,
    };
  }

  /**
   * POST /api/v1/users/institutions/generate-passwords
   * Tâche 2.2C — Génère les mots de passe en masse pour les comptes Ministère / Bailleur
   * et déclenche l'envoi des identifiants par e-mail via MailService.
   */
  @Post('institutions/generate-passwords')
  @Roles(RoleName.SUPER_ADMIN)
  async generateInstitutionalPasswordsBulk(
    @Body() body: { type?: 'ALL' | 'BAILLEUR' | 'MINISTERE'; userIds?: string[] },
    @CurrentUser() user: User,
  ) {
    const data = await this.usersService.genererMotsDePasseInstitutionnelsEnMasse(
      body,
      user.id,
    );
    return {
      success: true,
      message: `${data.succes_generation} mot(s) de passe généré(s) (${data.succes_envoi_email} e-mail(s) envoyé(s), ${data.echecs_envoi_email} échec(s)).`,
      data,
    };
  }

  @Get()
  async findAll(@Query('organizationId') organizationId: string, @CurrentUser() user: User) {
    if (user.role.name === RoleName.SUPER_ADMIN) {
      const users = await this.usersService.findAll(organizationId);
      return {
        success: true,
        data: users,
      };
    }

    // Un responsable ne peut voir que les utilisateurs de sa propre organisation
    if (!user.organizationId) {
      return {
        success: true,
        data: [user],
      };
    }

    const users = await this.usersService.findAll(user.organizationId);
    return {
      success: true,
      data: users,
    };
  }

  @Get(':id')
  async findById(@Param('id') id: string, @CurrentUser() user: User) {
    if (user.role.name !== RoleName.SUPER_ADMIN && user.id !== id) {
      const targetUser = await this.usersService.findById(id);
      if (targetUser.organizationId !== user.organizationId) {
        throw new ForbiddenException(
          "Accès refusé : vous n'avez pas l'autorisation de consulter ce profil.",
        );
      }
      return {
        success: true,
        data: targetUser,
      };
    }

    const targetUser = await this.usersService.findById(id);
    return {
      success: true,
      data: targetUser,
    };
  }

  @Put(':id')
  @Roles(RoleName.SUPER_ADMIN)
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() user: User,
  ) {
    const updated = await this.usersService.update(id, dto, user.id);
    return {
      success: true,
      message: 'Utilisateur mis à jour avec succès.',
      data: updated,
    };
  }

  @Delete('institutions/imported')
  @Roles(RoleName.SUPER_ADMIN)
  async deleteImportedInstitutionalAccounts() {
    const data = await this.usersService.supprimerComptesInstitutionnelsImportes();
    return {
      success: true,
      message: `${data.organisations_supprimees} entité(s) Bailleur / Ministère supprimée(s).`,
      data,
    };
  }

  @Delete(':id')
  @Roles(RoleName.SUPER_ADMIN)
  async delete(@Param('id') id: string, @CurrentUser() user: User) {
    await this.usersService.delete(id, user.id);
    return {
      success: true,
      message: 'Compte utilisateur supprimé avec succès.',
    };
  }
}
