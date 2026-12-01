import { Controller, Get } from '@nestjs/common';
import { RequireActiveSubscription } from '../../../common/decorators/require-active-subscription.decorator';
import { EntrepotsService } from './entrepots.service';

@Controller(['api/v1/entrepots', 'entrepots'])
@RequireActiveSubscription()
export class EntrepotsController {
  constructor(private readonly entrepotsService: EntrepotsService) {}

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
