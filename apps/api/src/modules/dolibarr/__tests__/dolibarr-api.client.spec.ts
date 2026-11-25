import { Test, TestingModule } from '@nestjs/testing';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { of, throwError } from 'rxjs';
import { AxiosResponse, AxiosHeaders, InternalAxiosRequestConfig } from 'axios';
import { DolibarrApiClient } from '../infrastructure/dolibarr-api.client';

/**
 * Tests unitaires — DolibarrApiClient
 *
 * Vérifie :
 * - L'authentification via DOLAPIKEY
 * - Le mécanisme de retry sur erreurs transitoires
 * - La gestion des erreurs non transitoires (pas de retry)
 * - Les méthodes spécifiques aux tiers (rechercherTiers, getTiers, creerTiers)
 */
describe('DolibarrApiClient', () => {
  let client: DolibarrApiClient;
  let httpMock: jest.Mocked<HttpService>;
  let configMock: jest.Mocked<ConfigService>;

  const TEST_BASE_URL = 'http://localhost:8081/api/index.php';
  const TEST_API_KEY = 'test-api-key-12345';

  const makeAxiosResponse = <T>(data: T, status = 200): AxiosResponse<T> => ({
    data,
    status,
    statusText: 'OK',
    headers: {},
    config: {
      headers: new AxiosHeaders(),
    } as InternalAxiosRequestConfig,
  });

  beforeEach(async () => {
    httpMock = {
      get: jest.fn(),
      post: jest.fn(),
      put: jest.fn(),
      delete: jest.fn(),
      patch: jest.fn(),
      head: jest.fn(),
      request: jest.fn(),
      axiosRef: {} as any,
    } as unknown as jest.Mocked<HttpService>;

    configMock = {
      get: jest.fn((key: string) => {
        const config: Record<string, any> = {
          'dolibarr.apiUrl': TEST_BASE_URL,
          'dolibarr.apiKey': TEST_API_KEY,
          'dolibarr.timeout': 5000,
          'dolibarr.maxRetries': 2,
          'dolibarr.retryDelayMs': 10, // Rapide pour les tests
          'DOLIBARR_API_URL': TEST_BASE_URL,
          'DOLIBARR_API_KEY': TEST_API_KEY,
        };
        return config[key];
      }),
    } as unknown as jest.Mocked<ConfigService>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DolibarrApiClient,
        { provide: HttpService, useValue: httpMock },
        { provide: ConfigService, useValue: configMock },
      ],
    }).compile();

    client = module.get<DolibarrApiClient>(DolibarrApiClient);
  });

  // ─── Authentification ──────────────────────────────────────────

  describe('authentification DOLAPIKEY', () => {
    it('devrait envoyer l\'en-tête DOLAPIKEY dans chaque requête GET', async () => {
      httpMock.get.mockReturnValue(of(makeAxiosResponse({ success: true })));

      await client.get('/test');

      expect(httpMock.get).toHaveBeenCalledWith(
        `${TEST_BASE_URL}/test`,
        expect.objectContaining({
          headers: expect.objectContaining({
            DOLAPIKEY: TEST_API_KEY,
          }),
        }),
      );
    });

    it('devrait envoyer l\'en-tête DOLAPIKEY dans chaque requête POST', async () => {
      httpMock.post.mockReturnValue(of(makeAxiosResponse('123')));

      await client.post('/thirdparties', { name: 'Test' });

      expect(httpMock.post).toHaveBeenCalledWith(
        `${TEST_BASE_URL}/thirdparties`,
        { name: 'Test' },
        expect.objectContaining({
          headers: expect.objectContaining({
            DOLAPIKEY: TEST_API_KEY,
          }),
        }),
      );
    });
  });

  // ─── Retry sur erreurs transitoires ────────────────────────────

  describe('retry sur erreurs transitoires', () => {
    it('devrait retenter en cas d\'erreur 500 et réussir au 2ème essai', async () => {
      const error500 = {
        response: { status: 500, data: 'Internal Server Error' },
        message: '500 Server Error',
        code: undefined,
      };

      httpMock.get
        .mockReturnValueOnce(throwError(() => error500))
        .mockReturnValueOnce(of(makeAxiosResponse({ ok: true })));

      const result = await client.get('/test-retry');

      expect(result).toEqual({ ok: true });
      expect(httpMock.get).toHaveBeenCalledTimes(2);
    });

    it('devrait retenter en cas d\'erreur ECONNREFUSED', async () => {
      const errorConn = {
        message: 'connect ECONNREFUSED',
        code: 'ECONNREFUSED',
        response: undefined,
      };

      httpMock.post
        .mockReturnValueOnce(throwError(() => errorConn))
        .mockReturnValueOnce(of(makeAxiosResponse('42')));

      const result = await client.post('/thirdparties', { name: 'Test' });

      expect(result).toBe('42');
      expect(httpMock.post).toHaveBeenCalledTimes(2);
    });

    it('devrait échouer définitivement après le nombre max de retries', async () => {
      const error503 = {
        response: { status: 503, data: 'Service Unavailable' },
        message: '503 Unavailable',
        code: undefined,
      };

      httpMock.get.mockReturnValue(throwError(() => error503));

      await expect(client.get('/toujours-en-panne')).rejects.toMatchObject({
        message: '503 Unavailable',
      });

      // 1 essai initial + 2 retries = 3 appels
      expect(httpMock.get).toHaveBeenCalledTimes(3);
    });
  });

  // ─── Pas de retry sur erreurs non transitoires ─────────────────

  describe('pas de retry sur erreurs non transitoires', () => {
    it('ne devrait PAS retenter en cas d\'erreur 400 Bad Request', async () => {
      const error400 = {
        response: { status: 400, data: 'Bad Request' },
        message: '400 Bad Request',
        code: undefined,
      };

      httpMock.post.mockReturnValue(throwError(() => error400));

      await expect(client.post('/thirdparties', {})).rejects.toMatchObject({
        message: '400 Bad Request',
      });

      // Un seul appel, pas de retry
      expect(httpMock.post).toHaveBeenCalledTimes(1);
    });

    it('ne devrait PAS retenter en cas d\'erreur 404', async () => {
      const error404 = {
        response: { status: 404, data: 'Not Found' },
        message: '404 Not Found',
        code: undefined,
      };

      httpMock.get.mockReturnValue(throwError(() => error404));

      await expect(client.get('/inconnu')).rejects.toMatchObject({
        message: '404 Not Found',
      });

      expect(httpMock.get).toHaveBeenCalledTimes(1);
    });
  });

  // ─── Méthodes tiers ────────────────────────────────────────────

  describe('rechercherTiers', () => {
    it('devrait retourner les tiers trouvés', async () => {
      const tiers = [{ id: '1', name: 'PHAOS' }];
      httpMock.get.mockReturnValue(of(makeAxiosResponse(tiers)));

      const result = await client.rechercherTiers('PHAOS');

      expect(result).toEqual(tiers);
    });

    it('devrait retourner un tableau vide sur 404 (aucun résultat)', async () => {
      const error404 = {
        response: { status: 404, data: 'No thirdparty found' },
        message: 'Request failed with status code 404',
        code: undefined,
      };
      httpMock.get.mockReturnValue(throwError(() => error404));

      const result = await client.rechercherTiers('Introuvable');

      expect(result).toEqual([]);
    });
  });

  describe('creerTiers', () => {
    it('devrait créer un tiers et retourner son id sous forme de string', async () => {
      httpMock.post.mockReturnValue(of(makeAxiosResponse(42)));

      const result = await client.creerTiers({
        name: 'Test Entreprise',
        client: 1,
        fournisseur: 0,
      });

      expect(result).toBe('42');
    });
  });

  describe('getTiers', () => {
    it('devrait récupérer un tiers par id', async () => {
      const tiers = { id: '10', name: 'Mon Tiers' };
      httpMock.get.mockReturnValue(of(makeAxiosResponse(tiers)));

      const result = await client.getTiers('10');

      expect(result).toEqual(tiers);
    });
  });
});
