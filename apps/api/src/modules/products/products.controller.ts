import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ProductsService } from './products.service';
import { ProductHistoryService } from './product-history.service';
import { CartographieQueryDto } from './dto/cartographie-query.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { SubscriptionActiveGuard } from '../../common/guards/subscription-active.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../identity/users/entities/user.entity';

@UseGuards(JwtAuthGuard, RolesGuard, SubscriptionActiveGuard)
@Controller('api/v1/products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly productHistoryService: ProductHistoryService,
  ) {}

  @Get('search')
  rechercher(@Query('q') query: string, @CurrentUser() user: User) {
    return this.productsService.rechercher(query, user);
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
