import { Controller, Get, Param, Query } from '@nestjs/common';
import { ProductsService } from './products.service';
import { ProductHistoryService } from './product-history.service';

@Controller('api/v1/products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly productHistoryService: ProductHistoryService,
  ) {}

  @Get('search')
  rechercher(@Query('q') query: string) {
    return this.productsService.rechercher(query);
  }

  @Get(':id/details')
  obtenirDetails(@Param('id') id: string) {
    return this.productsService.obtenirDetails(id);
  }

  @Get(':id/history')
  obtenirHistorique(@Param('id') id: string) {
    return this.productHistoryService.obtenirHistorique(id);
  }

  @Get(':id')
  obtenir(@Param('id') id: string) {
    return this.productsService.trouverParId(id);
  }
}
