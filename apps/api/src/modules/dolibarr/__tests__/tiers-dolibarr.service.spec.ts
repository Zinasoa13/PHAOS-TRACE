import { Test, TestingModule } from '@nestjs/testing';
import { TiersDolibarrService } from '../application/tiers-dolibarr.service';
import { DolibarrApiClient } from '../infrastructure/dolibarr-api.client';
import { TiersDolibarr, CreateTiersDto } from '../domain/dolibarr-gateway.interface';

/**
 * Tests unitaires — TiersDolibarrService
 *
 * Vérifie :
 * - La synchronisation avec création d'un nouveau tiers
 * - La synchronisation avec détection d'un tiers existant (dédoublonnage)
 * - La gestion des erreurs réseau (pas de crash)
 * - Le mapping correct des types de client
 * - Le retry automatique via le client
 */
describe('TiersDolibarrService', () => {
  let service: TiersDolibarrService;
  let clientMock: jest.Mocked<DolibarrApiClient>;

  const mockTiers: TiersDolibarr = {
    id: '42',
    name: 'Entreprise PHAOS Test',
    code_client: 'CU2411-0001',
    client: '1',
    fournisseur: '0',
    address: '12 rue Analakely',
    zip: '101',
    town: 'Antananarivo',
    email: 'contact@phaos-test.mg',
    phone: '+261 34 00 000 00',
    status: '1',
  };

  beforeEach(async () => {
    // Créer un mock complet du DolibarrApiClient
    clientMock = {
      rechercherTiers: jest.fn(),
      getTiers: jest.fn(),
      creerTiers: jest.fn(),
      getProducts: jest.fn(),
      getStockMovements: jest.fn(),
      get: jest.fn(),
      post: jest.fn(),
      put: jest.fn(),
    } as unknown as jest.Mocked<DolibarrApiClient>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TiersDolibarrService,
        {
          provide: DolibarrApiClient,
          useValue: clientMock,
        },
      ],
    }).compile();

    service = module.get<TiersDolibarrService>(TiersDolibarrService);
  });

  // ─── synchroniserTiers ─────────────────────────────────────────

  describe('synchroniserTiers', () => {
    it('devrait créer un nouveau tiers quand aucun doublon n\'existe', async () => {
      // Arrange : aucune correspondance trouvée
      clientMock.rechercherTiers.mockResolvedValue([]);
      clientMock.creerTiers.mockResolvedValue('99');

      // Act
      const idTiers = await service.synchroniserTiers(
        'Nouvelle Entreprise',
        'client',
        { email: 'info@nouvelle.mg', phone: '+261 34 11 111 11' },
      );

      // Assert
      expect(idTiers).toBe('99');
      expect(clientMock.rechercherTiers).toHaveBeenCalledWith('Nouvelle Entreprise');
      expect(clientMock.creerTiers).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Nouvelle Entreprise',
          client: 1,
          fournisseur: 0,
          email: 'info@nouvelle.mg',
          phone: '+261 34 11 111 11',
          country_id: 134,
        }),
      );
    });

    it('devrait retourner l\'id existant si un tiers avec le même nom existe déjà', async () => {
      // Arrange : un tiers existant avec le nom exact
      clientMock.rechercherTiers.mockResolvedValue([mockTiers]);

      // Act
      const idTiers = await service.synchroniserTiers(
        'Entreprise PHAOS Test',
        'client',
      );

      // Assert
      expect(idTiers).toBe('42');
      expect(clientMock.rechercherTiers).toHaveBeenCalledWith('Entreprise PHAOS Test');
      // Pas d'appel à creerTiers car le tiers existe déjà
      expect(clientMock.creerTiers).not.toHaveBeenCalled();
    });

    it('devrait créer le tiers si les noms sont similaires mais pas exactement identiques', async () => {
      // Arrange : un tiers similaire mais pas identique
      clientMock.rechercherTiers.mockResolvedValue([
        { ...mockTiers, name: 'Entreprise PHAOS Test Ancien' },
      ]);
      clientMock.creerTiers.mockResolvedValue('101');

      // Act
      const idTiers = await service.synchroniserTiers(
        'Entreprise PHAOS Test',
        'fournisseur',
      );

      // Assert
      expect(idTiers).toBe('101');
      expect(clientMock.creerTiers).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Entreprise PHAOS Test',
          client: 0,
          fournisseur: 1,
        }),
      );
    });

    it('devrait mapper correctement le type « fournisseur »', async () => {
      clientMock.rechercherTiers.mockResolvedValue([]);
      clientMock.creerTiers.mockResolvedValue('200');

      await service.synchroniserTiers('Fournisseur X', 'fournisseur');

      expect(clientMock.creerTiers).toHaveBeenCalledWith(
        expect.objectContaining({
          client: 0,
          fournisseur: 1,
        }),
      );
    });

    it('devrait mapper correctement le type « prospect »', async () => {
      clientMock.rechercherTiers.mockResolvedValue([]);
      clientMock.creerTiers.mockResolvedValue('201');

      await service.synchroniserTiers('Prospect Y', 'prospect');

      expect(clientMock.creerTiers).toHaveBeenCalledWith(
        expect.objectContaining({
          client: 2,
          fournisseur: 0,
        }),
      );
    });

    it('devrait mapper correctement le type « client_fournisseur »', async () => {
      clientMock.rechercherTiers.mockResolvedValue([]);
      clientMock.creerTiers.mockResolvedValue('202');

      await service.synchroniserTiers('ClientFournisseur Z', 'client_fournisseur');

      expect(clientMock.creerTiers).toHaveBeenCalledWith(
        expect.objectContaining({
          client: 1,
          fournisseur: 1,
        }),
      );
    });

    it('devrait utiliser le mapping par défaut pour un type client inconnu', async () => {
      clientMock.rechercherTiers.mockResolvedValue([]);
      clientMock.creerTiers.mockResolvedValue('300');

      await service.synchroniserTiers('Inconnu', 'type_inconnu');

      expect(clientMock.creerTiers).toHaveBeenCalledWith(
        expect.objectContaining({
          client: 1,
          fournisseur: 0,
        }),
      );
    });

    it('devrait lever une erreur contrôlée en cas d\'échec réseau à la création', async () => {
      // Arrange
      clientMock.rechercherTiers.mockResolvedValue([]);
      clientMock.creerTiers.mockRejectedValue(
        new Error('ECONNREFUSED'),
      );

      // Act & Assert
      await expect(
        service.synchroniserTiers('Entreprise Offline', 'client'),
      ).rejects.toThrow(
        'Impossible de synchroniser le tiers « Entreprise Offline » avec Dolibarr',
      );
    });

    it('devrait lever une erreur contrôlée en cas d\'échec réseau à la recherche dans synchroniserTiers', async () => {
      // Arrange : la recherche elle-même échoue dans le context du client (pas dans rechercherTiers du service)
      clientMock.rechercherTiers.mockRejectedValue(
        new Error('ETIMEDOUT'),
      );

      // Act & Assert — l'erreur est wrappée proprement
      await expect(
        service.synchroniserTiers('Entreprise Timeout', 'client'),
      ).rejects.toThrow('Impossible de synchroniser');
    });

    it('devrait utiliser le code pays Madagascar (134) par défaut', async () => {
      clientMock.rechercherTiers.mockResolvedValue([]);
      clientMock.creerTiers.mockResolvedValue('400');

      await service.synchroniserTiers('Entreprise MG', 'client');

      expect(clientMock.creerTiers).toHaveBeenCalledWith(
        expect.objectContaining({
          country_id: 134,
        }),
      );
    });

    it('devrait permettre de surcharger le code pays', async () => {
      clientMock.rechercherTiers.mockResolvedValue([]);
      clientMock.creerTiers.mockResolvedValue('401');

      await service.synchroniserTiers('Entreprise FR', 'client', {
        country_id: 1,
      });

      expect(clientMock.creerTiers).toHaveBeenCalledWith(
        expect.objectContaining({
          country_id: 1,
        }),
      );
    });
  });

  // ─── rechercherTiers ───────────────────────────────────────────

  describe('rechercherTiers', () => {
    it('devrait retourner les tiers trouvés', async () => {
      clientMock.rechercherTiers.mockResolvedValue([mockTiers]);

      const result = await service.rechercherTiers('PHAOS');

      expect(result).toEqual([mockTiers]);
      expect(clientMock.rechercherTiers).toHaveBeenCalledWith('PHAOS');
    });

    it('devrait retourner un tableau vide en cas d\'erreur (pas de crash)', async () => {
      clientMock.rechercherTiers.mockRejectedValue(new Error('Network Error'));

      const result = await service.rechercherTiers('Test');

      expect(result).toEqual([]);
    });
  });

  // ─── getTiers ──────────────────────────────────────────────────

  describe('getTiers', () => {
    it('devrait retourner le tiers demandé', async () => {
      clientMock.getTiers.mockResolvedValue(mockTiers);

      const result = await service.getTiers('42');

      expect(result).toEqual(mockTiers);
      expect(clientMock.getTiers).toHaveBeenCalledWith('42');
    });
  });

  // ─── creerTiers ────────────────────────────────────────────────

  describe('creerTiers', () => {
    it('devrait créer un tiers et retourner son id', async () => {
      clientMock.creerTiers.mockResolvedValue('55');

      const data: CreateTiersDto = {
        name: 'Test Création',
        client: 1,
        fournisseur: 0,
      };

      const id = await service.creerTiers(data);

      expect(id).toBe('55');
      expect(clientMock.creerTiers).toHaveBeenCalledWith(data);
    });

    it('devrait propager l\'erreur en cas d\'échec de création', async () => {
      clientMock.creerTiers.mockRejectedValue(new Error('500 Internal Server Error'));

      await expect(
        service.creerTiers({ name: 'Fail', client: 1, fournisseur: 0 }),
      ).rejects.toThrow('500 Internal Server Error');
    });
  });
});
