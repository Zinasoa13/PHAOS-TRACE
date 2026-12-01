import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RoleName } from '../../../common/enums';
import {
  CommandesService,
  type SynchroniserCommandeInput,
} from './commandes.service';

/**
 * Contrôleur REST de gestion du canal Commande (Tâche 2.3).
 * Réservé au Superadmin.
 */
@Controller('api/v1/commandes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.SUPER_ADMIN)
export class CommandesController {
  constructor(private readonly commandesService: CommandesService) {}

  /**
   * GET /api/v1/commandes/dolibarr
   * Liste les commandes validées issues de Dolibarr (statut 1) avec recherche.
   */
  @Get('dolibarr')
  async listerCommandesDolibarr(@Query('search') search?: string) {
    const data =
      await this.commandesService.listerCommandesDolibarrValidees(search);
    return {
      success: true,
      data,
    };
  }

  /**
   * GET /api/v1/commandes
   * Liste les commandes synchronisées dans SYSTEME PHAOS.
   */
  @Get()
  async listerCommandes() {
    const data = await this.commandesService.listerCommandesLocales();
    return {
      success: true,
      data,
    };
  }

  /**
   * GET /api/v1/commandes/:id/bon-commande
   * Exporte le bon de commande Dolibarr au format téléchargeable.
   */
  @Get(':id/bon-commande')
  async exporterBonCommande(
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { filename, content } =
      await this.commandesService.genererExportBonCommande(id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );
    res.send(content);
  }

  /**
   * GET /api/v1/commandes/:id
   * Détail d'une commande et de ses équipements réservés.
   */
  @Get(':id')
  async obtenirDetail(@Param('id') id: string) {
    const data = await this.commandesService.obtenirDetailCommande(id);
    return {
      success: true,
      data,
    };
  }

  /**
   * POST /api/v1/commandes/synchroniser
   * Confirme la prise en charge logistique dans PHAOS TRACE et réserve les produits/QR codes.
   */
  @Post('synchroniser')
  @HttpCode(HttpStatus.OK)
  async synchroniser(@Body() body: SynchroniserCommandeInput) {
    const data = await this.commandesService.synchroniserCommande(body);
    return {
      success: true,
      message: 'Commande synchronisée et produits réservés avec succès.',
      data,
    };
  }
}
