import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Body,
  Query,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { OrganizationsService } from './organizations.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { ValiderCompteInstitutionnelDto } from './dto/valider-compte-institutionnel.dto';
import { RequireActiveSubscription } from '../../common/decorators/require-active-subscription.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RoleName, OrganizationType } from '../../common/enums';
import { User } from '../identity/users/entities/user.entity';

@Controller('api/v1/organizations')
@RequireActiveSubscription()
export class OrganizationsController {
  constructor(private readonly orgService: OrganizationsService) {}

  @Post()
  @Roles(RoleName.SUPER_ADMIN)
  async create(@Body() dto: CreateOrganizationDto, @CurrentUser() user: User) {
    const org = await this.orgService.create(dto, user.id);
    return {
      success: true,
      message: 'Organisation créée avec succès.',
      data: org,
    };
  }

  @Get()
  async findAll(@Query('type') type: OrganizationType, @CurrentUser() user: User) {
    if (user.role.name === RoleName.SUPER_ADMIN) {
      const orgs = await this.orgService.findAll(type);
      return {
        success: true,
        data: orgs,
      };
    }

    // Un utilisateur non-SuperAdmin ne peut accéder qu'à sa propre organisation
    if (!user.organizationId) {
      return {
        success: true,
        data: [],
      };
    }
    const myOrg = await this.orgService.findById(user.organizationId);
    return {
      success: true,
      data: [myOrg],
    };
  }

  @Get(':id')
  async findById(@Param('id') id: string, @CurrentUser() user: User) {
    if (user.role.name !== RoleName.SUPER_ADMIN && user.organizationId !== id) {
      throw new ForbiddenException(
        "Accès refusé : vous n'avez pas l'autorisation d'accéder aux informations d'une autre organisation.",
      );
    }
    const org = await this.orgService.findById(id);
    return {
      success: true,
      data: org,
    };
  }

  @Put(':id')
  @Roles(RoleName.SUPER_ADMIN)
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateOrganizationDto,
    @CurrentUser() user: User,
  ) {
    const org = await this.orgService.update(id, dto, user.id);
    return {
      success: true,
      message: 'Organisation mise à jour avec succès.',
      data: org,
    };
  }

  /**
   * PUT /api/v1/organizations/:id/validation
   * Décision finale du Superadmin sur un compte Ministère ou Bailleur.
   */
  @Put(':id/validation')
  @Roles(RoleName.SUPER_ADMIN)
  async validerCompteInstitutionnel(
    @Param('id') id: string,
    @Body() dto: ValiderCompteInstitutionnelDto,
    @CurrentUser() user: User,
  ) {
    const org = await this.orgService.validerCompteInstitutionnel(
      id,
      dto,
      user.id,
    );
    return {
      success: true,
      message: 'Statut de validation du compte institutionnel mis à jour.',
      data: org,
    };
  }
}
