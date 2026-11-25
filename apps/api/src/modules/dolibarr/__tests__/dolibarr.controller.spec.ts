// ─── Mocks de modules ESM pour éviter les erreurs d'import ───────
jest.mock('@nestjs/axios', () => ({
  HttpService: jest.fn(),
  HttpModule: { register: jest.fn().mockReturnValue({}) },
}));

jest.mock('@nestjs/config', () => ({
  ConfigService: jest.fn(),
  registerAs: jest.fn(),
}));

import { DolibarrController, SynchroniserTiersDto } from '../presentation/dolibarr.controller';
import { TiersDolibarrService } from '../application/tiers-dolibarr.service';
import { HttpException } from '@nestjs/common';

describe('DolibarrController', () => {
  let controller: DolibarrController;
  let serviceMock: jest.Mocked<Pick<TiersDolibarrService, 'synchroniserTiers' | 'getTiers' | 'rechercherTiers'>>;

  beforeEach(() => {
    serviceMock = {
      synchroniserTiers: jest.fn(),
      getTiers: jest.fn(),
      rechercherTiers: jest.fn(),
    };

    controller = new DolibarrController(serviceMock as any);
  });

  it('devrait synchroniser un tiers avec succès et retourner id_tiers', async () => {
    serviceMock.synchroniserTiers.mockResolvedValue('123');

    const dto: SynchroniserTiersDto = {
      nom: 'Test Entreprise SARL',
      type_client: 'entreprise',
      details: {
        email: 'test@sarl.mg',
        town: 'Antsirabe',
      },
    };

    const res = await controller.synchroniserTiers(dto);
    expect(res).toEqual({
      success: true,
      message: 'Tiers synchronisé avec succès auprès de Dolibarr.',
      id_tiers: '123',
    });
    expect(serviceMock.synchroniserTiers).toHaveBeenCalledWith(
      'Test Entreprise SARL',
      'entreprise',
      { email: 'test@sarl.mg', town: 'Antsirabe' },
    );
  });

  it('devrait lever un HttpException BAD_GATEWAY en cas d\'erreur de synchronisation', async () => {
    serviceMock.synchroniserTiers.mockRejectedValue(new Error('Dolibarr inaccessible'));

    const dto: SynchroniserTiersDto = {
      nom: 'Panne Corp',
      type_client: 'client',
    };

    await expect(controller.synchroniserTiers(dto)).rejects.toThrow(HttpException);
  });

  it('devrait récupérer un tiers par son id', async () => {
    const mockTiers: any = { id: '123', name: 'Test' };
    serviceMock.getTiers.mockResolvedValue(mockTiers);

    const res = await controller.getTiers('123');
    expect(res).toEqual({ success: true, data: mockTiers });
  });

  it('devrait rechercher des tiers par nom', async () => {
    serviceMock.rechercherTiers.mockResolvedValue([{ id: '1', name: 'Alpha' } as any]);

    const res = await controller.rechercherTiers('Alpha');
    expect(res).toEqual({
      success: true,
      total: 1,
      data: [{ id: '1', name: 'Alpha' }],
    });
  });
});
