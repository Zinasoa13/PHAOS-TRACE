import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import { AxiosRequestConfig, AxiosError } from 'axios';
import {
  CreateTiersDto,
  TiersDolibarr,
} from '../domain/dolibarr-gateway.interface';

export interface FicheProduitDolibarr {
  id?: number | string;
  ref?: string;
  label?: string;
  description?: string;
  price?: number | string;
  price_ttc?: number | string;
  price_base_type?: string;
  [key: string]: unknown;
}

/**
 * Client HTTP bas-niveau pour l'API REST Dolibarr.
 *
 * Fonctionnalités :
 * - Authentification via en-tête DOLAPIKEY
 * - Timeout configurable
 * - Mécanisme de retry avec back-off exponentiel pour les erreurs transitoires
 * - Journalisation complète des échanges
 */
@Injectable()
export class DolibarrApiClient {
  private readonly logger = new Logger(DolibarrApiClient.name);

  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeout: number;
  private readonly maxRetries: number;
  private readonly retryDelayMs: number;

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {
    // Lecture de la configuration centralisée (dolibarr namespace) ou fallback env direct
    this.baseUrl = (
      this.configService.get<string>('dolibarr.apiUrl') ||
      this.configService.get<string>('DOLIBARR_API_URL') ||
      ''
    ).replace(/\/+$/, '');

    this.apiKey =
      this.configService.get<string>('dolibarr.apiKey') ||
      this.configService.get<string>('DOLIBARR_API_KEY') ||
      '';

    this.timeout =
      this.configService.get<number>('dolibarr.timeout') || 10000;

    this.maxRetries =
      this.configService.get<number>('dolibarr.maxRetries') || 3;

    this.retryDelayMs =
      this.configService.get<number>('dolibarr.retryDelayMs') || 1000;

    // Vérification de la configuration
    if (!this.baseUrl) {
      this.logger.error(
        'DOLIBARR_API_URL est manquante dans la configuration',
      );
    }

    if (!this.apiKey) {
      this.logger.error(
        'DOLIBARR_API_KEY est manquante dans la configuration',
      );
    }

    // Logs de diagnostic (sans afficher la clé API)
    this.logger.log(`Dolibarr URL chargée : ${this.baseUrl}`);
    this.logger.log(
      `Clé API présente : ${this.apiKey ? 'OUI' : 'NON'}`,
    );
    this.logger.log(
      `Timeout : ${this.timeout}ms | Max retries : ${this.maxRetries} | Délai retry : ${this.retryDelayMs}ms`,
    );
  }

  // ─── Helpers privés ───────────────────────────────────────────

  /** En-têtes d'authentification Dolibarr */
  private getHeaders(): Record<string, string> {
    if (!this.baseUrl || !this.apiKey) {
      throw new Error(
        'URL Dolibarr ou clé API manquante dans la configuration',
      );
    }

    return {
      DOLAPIKEY: this.apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  /**
   * Détermine si une erreur est transitoire et peut être retentée
   */
  private isTransientError(error: AxiosError): boolean {
    // Pas de réponse du serveur (réseau, timeout, DNS)
    if (!error.response) {
      const code = error.code || '';
      return ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN'].includes(code);
    }

    // Erreurs serveur 5xx
    const status = error.response.status;
    return status >= 500 && status < 600;
  }

  /**
   * Attend un délai avec back-off exponentiel
   */
  private delay(attempt: number): Promise<void> {
    const ms = this.retryDelayMs * Math.pow(2, attempt);
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Gestion centralisée des erreurs HTTP Dolibarr
   */
  private handleError(error: any, context: string): never {
    const status = error.response?.status;
    const responseData = error.response?.data;

    this.logger.error(`${context} : ${error.message}`);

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

  // ─── Méthodes HTTP génériques avec retry ──────────────────────

  /**
   * Exécute une requête GET avec retry automatique
   */
  async get<T = any>(
    path: string,
    params?: Record<string, any>,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const config: AxiosRequestConfig = {
      headers: this.getHeaders(),
      params,
      timeout: this.timeout,
    };

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        if (attempt > 0) {
          this.logger.warn(
            `Retry ${attempt}/${this.maxRetries} pour GET ${path}`,
          );
        }

        const response = await firstValueFrom(
          this.httpService.get<T>(url, config),
        );

        this.logger.debug(`GET ${path} → ${response.status}`);
        return response.data;
      } catch (error) {
        if (
          attempt < this.maxRetries &&
          this.isTransientError(error as AxiosError)
        ) {
          this.logger.warn(
            `Erreur transitoire GET ${path} (tentative ${attempt + 1}/${this.maxRetries}) : ${(error as Error).message}`,
          );
          await this.delay(attempt);
          continue;
        }

        this.handleError(error, `Erreur GET ${path}`);
      }
    }

    // Ne devrait jamais arriver — sécurité TypeScript
    throw new Error(`Échec GET ${path} après ${this.maxRetries} tentatives`);
  }

  /**
   * Exécute une requête POST avec retry automatique
   */
  async post<T = any>(
    path: string,
    data?: any,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const config: AxiosRequestConfig = {
      headers: this.getHeaders(),
      timeout: this.timeout,
    };

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        if (attempt > 0) {
          this.logger.warn(
            `Retry ${attempt}/${this.maxRetries} pour POST ${path}`,
          );
        }

        const response = await firstValueFrom(
          this.httpService.post<T>(url, data, config),
        );

        this.logger.debug(`POST ${path} → ${response.status}`);
        return response.data;
      } catch (error) {
        if (
          attempt < this.maxRetries &&
          this.isTransientError(error as AxiosError)
        ) {
          this.logger.warn(
            `Erreur transitoire POST ${path} (tentative ${attempt + 1}/${this.maxRetries}) : ${(error as Error).message}`,
          );
          await this.delay(attempt);
          continue;
        }

        this.handleError(error, `Erreur POST ${path}`);
      }
    }

    throw new Error(`Échec POST ${path} après ${this.maxRetries} tentatives`);
  }

  /**
   * Exécute une requête PUT avec retry automatique
   */
  async put<T = any>(
    path: string,
    data?: any,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const config: AxiosRequestConfig = {
      headers: this.getHeaders(),
      timeout: this.timeout,
    };

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        if (attempt > 0) {
          this.logger.warn(
            `Retry ${attempt}/${this.maxRetries} pour PUT ${path}`,
          );
        }

        const response = await firstValueFrom(
          this.httpService.put<T>(url, data, config),
        );

        this.logger.debug(`PUT ${path} → ${response.status}`);
        return response.data;
      } catch (error) {
        if (
          attempt < this.maxRetries &&
          this.isTransientError(error as AxiosError)
        ) {
          this.logger.warn(
            `Erreur transitoire PUT ${path} (tentative ${attempt + 1}/${this.maxRetries}) : ${(error as Error).message}`,
          );
          await this.delay(attempt);
          continue;
        }

        this.handleError(error, `Erreur PUT ${path}`);
      }
    }

    throw new Error(`Échec PUT ${path} après ${this.maxRetries} tentatives`);
  }

  // ─── Méthodes métier existantes (compatibilité) ───────────────

  /**
   * Récupération des produits depuis Dolibarr
   */
  async getProducts(limit = 5, page = 0) {
    return this.get('/products', { limit, page });
  }

  /** Récupère une fiche produit Dolibarr par son identifiant. */
  async recupererFicheProduit(
    idProduitDolibarr: string,
  ): Promise<FicheProduitDolibarr> {
    const id = idProduitDolibarr.trim();
    if (!id) {
      throw new Error('Identifiant produit Dolibarr manquant');
    }
    return this.get<FicheProduitDolibarr>(
      `/products/${encodeURIComponent(id)}`,
    );
  }

  /**
   * Récupération des mouvements de stock depuis Dolibarr
   */
  async getStockMovements(warehouseId: number) {
    return this.get('/stockmovements', {
      sqlfilters: `fk_entrepot:eq:${warehouseId}`,
    });
  }

  // ─── Méthodes Tiers / Thirdparties ────────────────────────────

  /**
   * Recherche des tiers par nom dans Dolibarr
   * @param nom - Nom ou raison sociale à rechercher
   * @returns Liste des tiers correspondants
   */
  async rechercherTiers(nom: string): Promise<TiersDolibarr[]> {
    try {
      const result = await this.get<TiersDolibarr[]>('/thirdparties', {
        sqlfilters: `(t.nom:like:'%${nom}%')`,
        limit: 100,
      });
      this.logger.log(
        `Recherche tiers « ${nom} » : ${Array.isArray(result) ? result.length : 0} résultat(s)`,
      );
      return Array.isArray(result) ? result : [];
    } catch (error: any) {
      // Dolibarr renvoie 404 quand aucun résultat
      if (error.response?.status === 404) {
        this.logger.log(`Recherche tiers « ${nom} » : aucun résultat`);
        return [];
      }
      throw error;
    }
  }

  /**
   * Récupère un tiers par son identifiant Dolibarr
   * @param id - Identifiant du tiers
   */
  async getTiers(id: string): Promise<TiersDolibarr> {
    this.logger.log(`Récupération du tiers Dolibarr id=${id}`);
    return this.get<TiersDolibarr>(`/thirdparties/${id}`);
  }

  /**
   * Crée un nouveau tiers dans Dolibarr
   * @param data - Données du tiers
   * @returns L'identifiant (id) du tiers créé
   */
  async creerTiers(data: CreateTiersDto): Promise<string> {
    this.logger.log(
      `Création tiers Dolibarr : « ${data.name} » (client=${data.client}, fournisseur=${data.fournisseur})`,
    );

    const id = await this.post<string | number>('/thirdparties', data);
    const idStr = String(id);

    this.logger.log(`Tiers créé avec succès — id Dolibarr : ${idStr}`);
    return idStr;
  }
}
