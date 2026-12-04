import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Query, UseGuards } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { RoleName } from '../../common/enums';
import { ProductsService } from './products.service';
import { ProductHistoryService } from './product-history.service';
import { CartographieQueryDto } from './dto/cartographie-query.dto';
import { RequireActiveSubscription } from '../../common/decorators/require-active-subscription.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../identity/users/entities/user.entity';

@RequireActiveSubscription()
@Controller('api/v1/products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly productHistoryService: ProductHistoryService,
  ) {}

  @Delete('imports')
  @Roles(RoleName.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  async supprimerProduitsImportes(@Query('lotId') lotId?: string) {
    const data = await this.productsService.supprimerProduitsImportes(lotId);
    return {
      success: true,
      message: `${data.produits_supprimes} produit(s) importé(s) supprimé(s).`,
      data,
    };
  }

  @Get('search')
  rechercher(@Query('q') query: string, @CurrentUser() user: User) {
    return this.productsService.rechercher(query, user);
  }

  /**
   * GET /api/v1/products/lots
   * Lots sélectionnables dans le formulaire de création d'entreprise /
   * compte responsable fournisseur, avec caractéristiques et références.
   */
  @Get('lots')
  listerLots(
    @Query('entrepriseId') entrepriseId: string | undefined,
    @CurrentUser() user: User,
  ) {
    return this.productsService.listerLotsProduit(entrepriseId, user);
  }

  @Get(':id/details')
  obtenirDetails(@Param('id') id: string, @CurrentUser() user: User) {
    return this.productsService.obtenirDetails(id, user);
  }

  @Get(':id/history')
  obtenirHistorique(@Param('id') id: string, @CurrentUser() user: User) {
    return this.productHistoryService.obtenirHistorique(id, user);
  }

  @Get(':id/map')
  obtenirTrajet(
    @Param('id') id: string,
    @Query() filtres: CartographieQueryDto,
    @CurrentUser() user: User,
  ) {
    return this.productsService.obtenirTrajet(id, filtres, user);
  }

  @Get(':id')
  obtenir(@Param('id') id: string, @CurrentUser() user: User) {
    return this.productsService.trouverParId(id, user);
  }
}
