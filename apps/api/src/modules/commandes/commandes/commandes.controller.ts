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

@Controller('api/v1/commandes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.SUPER_ADMIN)
export class CommandesController {
  constructor(private readonly commandesService: CommandesService) {}

  @Get('dolibarr')
  async listerCommandesDolibarr(@Query('search') search?: string) {
    const data = await this.commandesService.listerCommandesDolibarrValidees(
      search,
    );
    return {
      success: true,
      data,
    };
  }

  @Get('dolibarr/validees')
  async listerCommandesDolibarrValidees(
    @Query('q') q?: string,
    @Query('search') search?: string,
  ) {
    const data = await this.commandesService.listerCommandesDolibarrValidees(
      q ?? search,
    );
    return {
      success: true,
      data,
    };
  }

  @Get()
  async listerCommandesLocales() {
    const data = await this.commandesService.listerCommandesLocales();
    return {
      success: true,
      data,
    };
  }

  @Get('dolibarr/:idOuRef/apercu')
  async obtenirApercuDolibarr(@Param('idOuRef') idOuRef: string) {
    const data = await this.commandesService.obtenirDetailCommande(idOuRef);
    return {
      success: true,
      data,
    };
  }

  @Get(':idOuRef')
  async obtenirDetailCommande(@Param('idOuRef') idOuRef: string) {
    const data = await this.commandesService.obtenirDetailCommande(idOuRef);
    return {
      success: true,
      data,
    };
  }

  @Post('synchroniser')
  @HttpCode(HttpStatus.CREATED)
  async synchroniserCommande(@Body() body: SynchroniserCommandeInput) {
    const data = await this.commandesService.synchroniserCommande(body);
    return {
      success: true,
      data,
    };
  }

  @Get(':idOuRef/bon-commande')
  async exporterBonCommande(
    @Param('idOuRef') idOuRef: string,
    @Res() res: Response,
  ) {
    const { filename, content } =
      await this.commandesService.genererExportBonCommande(idOuRef);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(content);
  }

  @Get(':idOuRef/bon-commande/export')
  async exporterBonCommandeAlias(
    @Param('idOuRef') idOuRef: string,
    @Res() res: Response,
  ) {
    const { filename, content } =
      await this.commandesService.genererExportBonCommande(idOuRef);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(content);
  }
}
