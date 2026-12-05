import {
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequireActiveSubscription } from '../../../common/decorators/require-active-subscription.decorator';
import { RoleName } from '../../../common/enums';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CreateEntrepotDto } from '../dto/create-entrepot.dto';
import { EntrepotsService } from './entrepots.service';

@Controller(['api/v1/entrepots', 'entrepots'])
@RequireActiveSubscription()
export class EntrepotsController {
  constructor(private readonly entrepotsService: EntrepotsService) {}

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.SUPER_ADMIN)
  async lister() {
    return { success: true, data: await this.entrepotsService.lister() };
  }

  @Get('lots-disponibles')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.SUPER_ADMIN)
  async listerLotsDisponibles() {
    return {
      success: true,
      data: await this.entrepotsService.listerLotsDisponibles(),
    };
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.SUPER_ADMIN)
  async creer(@Body() dto: CreateEntrepotDto) {
    return {
      success: true,
      message: 'Entrepôt créé et stock synchronisé avec Dolibarr.',
      data: await this.entrepotsService.creer(dto),
    };
  }

  /**
   * GET /api/v1/entrepots/transit
   * Tâche 2.5 — Expose le compteur global et par entrepôt des unités en transit.
   */
  @Get('transit')
  async obtenirCompteurTransit() {
    const data = await this.entrepotsService.obtenirCompteurUnitesEnTransit();
    return {
      success: true,
      data,
    };
  }
}
