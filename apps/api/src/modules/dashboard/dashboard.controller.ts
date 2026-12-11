import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RoleName } from '../../common/enums';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { User } from '../identity/users/entities/user.entity';
import { CartographieService } from './cartographie.service';
import { DashboardService } from './dashboard.service';

@Controller('api/v1/dashboard')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('superadmin')
  @Roles(RoleName.SUPERADMIN)
  obtenirSuperadmin() {
    return this.dashboardService.obtenirSuperadmin();
  }

  @Get('entreprise')
  @Roles(RoleName.SUPERADMIN, RoleName.RESPONSABLE_ENTREPRISE)
  obtenirEntreprise(@CurrentUser() user: User) {
    return this.dashboardService.obtenirEntreprise(user);
  }

  @Get('institutionnel')
  @Roles(RoleName.SUPERADMIN, RoleName.MINISTERE)
  obtenirInstitutionnel(@CurrentUser() user: User) {
    return this.dashboardService.obtenirInstitutionnel(user);
  }
}

@Controller('api/v1/cartographie')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CartographieController {
  constructor(private readonly cartographieService: CartographieService) {}

  @Get('entreprise')
  @Roles(RoleName.SUPERADMIN, RoleName.RESPONSABLE_ENTREPRISE)
  obtenirEntreprise(
    @CurrentUser() user: User,
    @Query('region') region?: string,
  ) {
    return this.cartographieService.obtenirEntreprise(user, region);
  }

  @Get('institutionnelle')
  @Roles(RoleName.SUPERADMIN, RoleName.MINISTERE)
  obtenirInstitutionnelle(
    @CurrentUser() user: User,
    @Query('region') region?: string,
    @Query('statut') statut?: string,
  ) {
    return this.cartographieService.obtenirInstitutionnelle(
      user,
      region,
      statut,
    );
  }
}
