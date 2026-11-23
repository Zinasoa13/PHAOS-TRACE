import {
  Controller,
  Get,
  Query,
  HttpException,
  HttpStatus,
} from '@nestjs/common';

import { DolibarrApiClient } from './dolibarr-api.client';

@Controller('test-api')
export class TestApiController {
  constructor(
    private readonly dolibarrApiClient: DolibarrApiClient,
  ) {}

  @Get('products')
  async testGetProducts(@Query('limit') limit?: string) {
    try {
      const products = await this.dolibarrApiClient.getProducts(
        Number(limit) || 5,
        0,
      );

      return {
        success: true,
        message: 'Connexion à Dolibarr réussie !',
        total: Array.isArray(products) ? products.length : undefined,
        data: products,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Échec de la connexion à Dolibarr',
          error: error.response?.data || error.message,
        },
        error.response?.status || HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}