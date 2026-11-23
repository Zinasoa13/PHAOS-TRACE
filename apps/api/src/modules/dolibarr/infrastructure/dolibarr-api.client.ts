import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';

@Injectable()
export class DolibarrApiClient {
  private readonly logger = new Logger(DolibarrApiClient.name);

  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {
    this.baseUrl = (
      this.configService.get<string>('DOLIBARR_API_URL') || ''
    ).replace(/\/+$/, '');

    this.apiKey =
      this.configService.get<string>('DOLIBARR_API_KEY') || '';

    // Vérification de la configuration
    if (!this.baseUrl) {
      this.logger.error(
        'DOLIBARR_API_URL est manquante dans le fichier .env',
      );
    }

    if (!this.apiKey) {
      this.logger.error(
        'DOLIBARR_API_KEY est manquante dans le fichier .env',
      );
    }

    // Logs de diagnostic (sans afficher la clé API)
    this.logger.log(`Dolibarr URL chargée : ${this.baseUrl}`);
    this.logger.log(
      `Clé API présente : ${this.apiKey ? 'OUI' : 'NON'}`,
    );
  }

  /**
   * Headers utilisés pour les requêtes vers Dolibarr
   */
  private getHeaders() {
    if (!this.baseUrl || !this.apiKey) {
      throw new Error(
        'URL Dolibarr ou clé API manquante dans le fichier .env',
      );
    }

    return {
      DOLAPIKEY: this.apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  /**
   * Gestion centralisée des erreurs HTTP Dolibarr
   */
  private handleError(error: any, context: string): never {
    const status = error.response?.status;
    const responseData = error.response?.data;

    this.logger.error(
      `${context} : ${error.message}`,
    );

    if (status) {
      this.logger.error(`Code HTTP Dolibarr : ${status}`);
    }

    if (responseData) {
      this.logger.error(
        `Réponse Dolibarr : ${JSON.stringify(responseData)}`,
      );
    }

    if (!error.response) {
      this.logger.error(
        'Aucune réponse HTTP reçue. Vérifie la connexion à Dolibarr.',
      );
    }

    throw error;
  }

  /**
   * Récupération des produits depuis Dolibarr
   */
  async getProducts(limit = 5, page = 0) {
    try {
      const response = await firstValueFrom(
        this.httpService.get(`${this.baseUrl}/products`, {
          headers: this.getHeaders(),
          params: {
            limit,
            page,
          },
        }),
      );

      this.logger.log('Produits Dolibarr récupérés avec succès');

      return response.data;
    } catch (error) {
      this.handleError(error, 'Erreur lors de la récupération des produits');
    }
  }

  /**
   * Récupération des mouvements de stock depuis Dolibarr
   */
  async getStockMovements(warehouseId: number) {
    try {
      const response = await firstValueFrom(
        this.httpService.get(`${this.baseUrl}/stockmovements`, {
          headers: this.getHeaders(),
          params: {
            sqlfilters: `fk_entrepot:eq:${warehouseId}`,
          },
        }),
      );

      this.logger.log(
        `Mouvements de stock récupérés pour l'entrepôt ${warehouseId}`,
      );

      return response.data;
    } catch (error) {
      this.handleError(
        error,
        'Erreur lors de la récupération des mouvements de stock',
      );
    }
  }
}