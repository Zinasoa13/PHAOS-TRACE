jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
  InjectDataSource: () => () => undefined,
}));

import { ProductsService } from './products.service';

describe('ProductsService - validation QR par lot', () => {
  const creerService = () => {
    const service = Object.create(ProductsService.prototype) as ProductsService;
    const transaction = jest.fn();
    const qrCodeGeneratorService = {
      verifierPayload: jest.fn((payload: string) => ({
        valide: true,
        numero_serie: payload === 'payload-1' ? 'SERIE-1' : 'SERIE-2',
      })),
    };

    Object.assign(service, {
      dataSource: { transaction },
      qrCodeGeneratorService,
    });

    return { service, transaction };
  };

  const creerProduit = (overrides: Record<string, string>) => ({
    numero_serie: 'SERIE-1',
    numero_lot: 'LOT-1',
    modele: 'Modèle test',
    payload_qr: 'payload-1',
    code_qr: 'QR-1',
    ...overrides,
  });

  it('rejette les codes QR répétés avant toute persistance', async () => {
    const { service, transaction } = creerService();

    await expect(
      service.validerEtSynchroniserProduits([
        creerProduit({}),
        creerProduit({
          numero_serie: 'SERIE-2',
          payload_qr: 'payload-2',
        }),
      ]),
    ).rejects.toThrow('Chaque produit doit avoir un code QR et un payload distincts');

    expect(transaction).not.toHaveBeenCalled();
  });

  it('refuse de valider plusieurs lots dans la même requête', async () => {
    const { service, transaction } = creerService();

    await expect(
      service.validerEtSynchroniserProduits([
        creerProduit({}),
        creerProduit({
          numero_serie: 'SERIE-2',
          numero_lot: 'LOT-2',
          payload_qr: 'payload-2',
          code_qr: 'QR-2',
        }),
      ]),
    ).rejects.toThrow('La validation doit porter sur un seul lot à la fois');

    expect(transaction).not.toHaveBeenCalled();
  });
});

describe('ProductsService - suppression du lot importé', () => {
  it('conserve les données locales si la suppression dans Dolibarr échoue', async () => {
    const service = Object.create(ProductsService.prototype) as ProductsService;
    const transaction = jest.fn();
    const dolibarrService = {
      supprimerFicheProduit: jest
        .fn()
        .mockRejectedValue(new Error('Dolibarr indisponible')),
    };
    const produitsRepository = {
      find: jest.fn().mockResolvedValue([
        {
          numero_serie: 'SERIE-42',
          id_produit_dolibarr: '42',
        },
      ]),
    };

    Object.assign(service, {
      dataSource: { transaction },
      dolibarrService,
      produitsRepository,
    });

    await expect(
      service.supprimerProduitsImportes('lot-import-1'),
    ).rejects.toThrow('Les données PHAOS sont conservées');

    expect(dolibarrService.supprimerFicheProduit).toHaveBeenCalledWith('42');
    expect(transaction).not.toHaveBeenCalled();
  });
});
