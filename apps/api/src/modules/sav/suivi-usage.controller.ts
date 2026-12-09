import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AgentType, RoleName } from '../../common/enums';
import { User } from '../identity/users/entities/user.entity';
import { CreateUsageFollowupDto } from './dto/create-usage-followup.dto';
import { SuiviUsageService } from './suivi-usage.service';

@Controller('api/v1/sav')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SuiviUsageController {
  constructor(private readonly suiviUsageService: SuiviUsageService) {}

  private verifierAgentTerrainSimplePhaos(user: User): void {
    const roleName =
      typeof user.role === 'string' ? user.role : user.role?.name ?? '';
    if (roleName === RoleName.SUPER_ADMIN) return;

    const subRole = (user.subRole || '').trim().toUpperCase();
    if (
      roleName !== RoleName.FIELD_AGENT ||
      (user.agentType !== AgentType.INTERNAL && subRole !== 'PHAOS')
    ) {
      throw new ForbiddenException(
        'Accès refusé : Suivi d’usage SAV réservé à l’Agent terrain simple (PHAOS).',
      );
    }
  }

  @Get('menages-beneficiaires')
  @Roles(RoleName.SUPER_ADMIN, RoleName.FIELD_AGENT)
  async listerMenagesBeneficiaires(@CurrentUser() user: User) {
    this.verifierAgentTerrainSimplePhaos(user);
    return {
      success: true,
      data: await this.suiviUsageService.listerMenagesBeneficiaires(),
    };
  }

  @Get('suivi-usage')
  @Roles(
    RoleName.SUPER_ADMIN,
    RoleName.COMPANY_MANAGER,
    RoleName.STOCK_MANAGER,
    RoleName.FIELD_AGENT,
  )
  async listerSuivis() {
    return {
      success: true,
      data: await this.suiviUsageService.listerSuivis(),
    };
  }

  @Get('suivi-usage/statistiques')
  @Roles(
    RoleName.SUPER_ADMIN,
    RoleName.COMPANY_MANAGER,
    RoleName.STOCK_MANAGER,
  )
  async obtenirStatistiques() {
    return {
      success: true,
      data: await this.suiviUsageService.obtenirStatistiques(),
    };
  }

  @Post('suivi-usage')
  @Roles(RoleName.SUPER_ADMIN, RoleName.FIELD_AGENT)
  @HttpCode(HttpStatus.CREATED)
  async creerSuiviUsage(
    @Body() dto: CreateUsageFollowupDto,
    @CurrentUser() user: User,
  ) {
    this.verifierAgentTerrainSimplePhaos(user);
    const data = await this.suiviUsageService.creerSuiviUsage(dto, user.id);
    return {
      success: true,
      message: "Suivi d'usage SAV enregistré avec succès.",
      data,
    };
  }
}
