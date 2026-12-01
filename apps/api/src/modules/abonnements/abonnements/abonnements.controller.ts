import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RoleName } from '../../../common/enums';
import { AbonnementsService } from './abonnements.service';
import { StatutAbonnement } from '../enums/statut-abonnement.enum';

/**
 * Contrôleur REST d'administration des abonnements clients (Tâche 1.3).
 * Strictement réservé au rôle SUPER_ADMIN.
 */
@Controller('api/v1/abonnements')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.SUPER_ADMIN)
export class AbonnementsController {
  constructor(private readonly abonnementsService: AbonnementsService) {}

  /**
   * GET /api/v1/abonnements
   * Liste l'ensemble des abonnements clients avec leurs métadonnées utilisateur/organisation
   * et le pourcentage de validité restant calculé en temps réel.
   */
  @Get()
  async listerAbonnements(@Query('statut') statut?: StatutAbonnement) {
    const abonnements = await this.abonnementsService.listerAbonnements(statut);
    return {
      success: true,
      data: abonnements,
    };
  }

  /**
   * POST /api/v1/abonnements/:id/reactiver
   * Réactive un abonnement pour une nouvelle période de 30 jours à compter de maintenant.
   */
  @Post(':id/reactiver')
  @HttpCode(HttpStatus.OK)
  async reactiverAbonnement(@Param('id', new ParseUUIDPipe()) id: string) {
    const abonnement = await this.abonnementsService.reactiverAbonnement(id);
    return {
      success: true,
      message: 'Abonnement réactivé avec succès pour une durée de 30 jours.',
      data: abonnement,
    };
  }
}
