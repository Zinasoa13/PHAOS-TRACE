import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RoleName } from '../../common/enums';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { User } from '../identity/users/entities/user.entity';
import { FiltreHistoriqueDto } from './dto/filtre-historique.dto';
import { HistoriqueService } from './historique.service';

@Controller('api/v1/historique')
@UseGuards(JwtAuthGuard, RolesGuard)
export class HistoriqueController {
  constructor(private readonly historiqueService: HistoriqueService) {}

  /** Journal des mouvements produit, limité au périmètre du compte. */
  @Get()
  @Roles(RoleName.SUPERADMIN, RoleName.RESPONSABLE_ENTREPRISE, RoleName.MINISTERE)
  async journal(
    @CurrentUser() user: User,
    @Query() filtres: FiltreHistoriqueDto,
  ) {
    return {
      success: true,
      data: await this.historiqueService.journal(user, filtres),
    };
  }

  /** Revendeurs extraits de l'historique des ventes du périmètre. */
  @Get('revendeurs')
  @Roles(RoleName.SUPERADMIN, RoleName.RESPONSABLE_ENTREPRISE)
  async revendeurs(@CurrentUser() user: User) {
    return {
      success: true,
      data: await this.historiqueService.revendeurs(user),
    };
  }
}
