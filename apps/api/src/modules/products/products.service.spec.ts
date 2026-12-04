jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
  InjectDataSource: () => () => undefined,
}));

import { Brackets } from 'typeorm';
import { ProductsService } from './products.service';
import type { User } from '../identity/users/entities/user.entity';

describe('ProductsService - validation QR en masse', () => {
  const creerService = () => {
    const service = Object.create(ProductsService.prototype) as ProductsService;
    const transaction = jest.fn().mockResolvedValue([]);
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

  it('accepte la validation en masse de produits appartenant à plusieurs lots', async () => {
    const { service, transaction } = creerService();

    const result = await service.validerEtSynchroniserProduits([
      creerProduit({}),
      creerProduit({
        numero_serie: 'SERIE-2',
        numero_lot: 'LOT-2',
        payload_qr: 'payload-2',
        code_qr: 'QR-2',
      }),
    ]);

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(result.total).toBe(0);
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

describe('ProductsService - recherche', () => {
  const creerRecherche = () => {
    let whereCondition: Brackets | undefined;
    const queryBuilder = {
      leftJoinAndSelect: jest.fn(),
      where: jest.fn(),
      orderBy: jest.fn(),
      take: jest.fn(),
      getMany: jest.fn().mockResolvedValue([]),
    };
    queryBuilder.leftJoinAndSelect.mockReturnValue(queryBuilder);
    queryBuilder.where.mockImplementation((condition: Brackets) => {
      whereCondition = condition;
      return queryBuilder;
    });
    queryBuilder.orderBy.mockReturnValue(queryBuilder);
    queryBuilder.take.mockReturnValue(queryBuilder);

    const service = Object.create(ProductsService.prototype) as ProductsService;
    Object.assign(service, {
      produitsRepository: {
        createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
      },
    });

    return {
      service,
      getWhereCondition: () => whereCondition,
    };
  };

  const user = { role: { name: 'SUPER_ADMIN' } } as User;

  async function getSearchConditions(query: string, serialOnly = false) {
    const { service, getWhereCondition } = creerRecherche();
    await expect(
      service.rechercher(query, user, serialOnly),
    ).rejects.toThrow(
      'Produit non trouvé',
    );

    const conditions = {
      where: jest.fn().mockReturnThis(),
      orWhere: jest.fn().mockReturnThis(),
    };
    const whereCondition = getWhereCondition();
    if (!whereCondition) throw new Error('Conditions de recherche absentes');
    whereCondition.whereFactory(conditions as never);

    return conditions;
  }

  it('ne compare pas un numéro de série au UUID de codeQr', async () => {
    const conditions = await getSearchConditions('PM07');

    expect(conditions.orWhere).not.toHaveBeenCalledWith(
      'codeQr.id = :id',
      expect.anything(),
    );
  });

  it('compare codeQr.id uniquement lorsque la valeur est un UUID', async () => {
    const conditions = await getSearchConditions(
      '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
    );

    expect(conditions.orWhere).toHaveBeenCalledWith('codeQr.id = :id', {
      id: '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
    });
  });

  it('limite le mode Web au numéro de série', async () => {
    const conditions = await getSearchConditions('PM07', true);

    expect(conditions.where).toHaveBeenCalledWith(
      'produit.numero_serie ILIKE :partiel',
      { partiel: '%PM07%' },
    );
    expect(conditions.orWhere).not.toHaveBeenCalled();
  });
});
