import { Controller, Get, Param, Query } from '@nestjs/common';
import { ProductsService } from './products.service';

@Controller('api/v1/products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get('search')
  rechercher(@Query('q') query: string) {
    return this.productsService.rechercher(query);
  }

  @Get(':id/details')
  obtenirDetails(@Param('id') id: string) {
    return this.productsService.obtenirDetails(id);
  }

  @Get(':id')
  obtenir(@Param('id') id: string) {
    return this.productsService.trouverParId(id);
  }
}
