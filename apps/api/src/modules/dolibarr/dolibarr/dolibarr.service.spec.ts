jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { of, throwError } from 'rxjs';
import {
  DolibarrApiClient,
  FicheProduitDolibarr,
} from '../infrastructure/dolibarr-api.client';
import { Produit } from '../../products/entities/produit.entity';
import { DolibarrService } from './dolibarr.service';

describe('DolibarrService produit read-back and company association', () => {
  const configService = {
    get: jest.fn((key: string) =>
      key === 'dolibarr.apiUrl' ? 'https://dolibarr.test' : 'api-key',
    ),
  };
  const httpService = {
    get: jest.fn(),
    put: jest.fn(),
    post: jest.fn(),
  };
  const dolibarrApiClient = {
    recupererFicheProduit: jest.fn(),
    getTiers: jest.fn(),
    delete: jest.fn(),
  };

  let service: DolibarrService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new DolibarrService(
      httpService as unknown as HttpService,
      configService as unknown as ConfigService,
      undefined,
      dolibarrApiClient as unknown as DolibarrApiClient,
    );
  });

  it('relit la fiche produit par son ID Dolibarr', async () => {
    const fiche: FicheProduitDolibarr = { id: 42, ref: 'SERIE-42' };
    dolibarrApiClient.recupererFicheProduit.mockResolvedValue(fiche);

    await expect(service.recupererFicheProduitParId('42')).resolves.toBe(fiche);
    expect(dolibarrApiClient.recupererFicheProduit).toHaveBeenCalledWith('42');
  });

  it('refuse de rattacher un lot sans ID de tiers Dolibarr', async () => {
    await expect(
      service.rattacherEntrepriseEtResponsableAuLot([], {
        entrepriseNom: 'Entreprise',
        lotCode: 'LOT-1',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('lit le tiers par ID et synchronise les champs entreprise sur les produits du lot', async () => {
    dolibarrApiClient.getTiers.mockResolvedValue({
      name: 'Entreprise Dolibarr',
      array_options: { options_responsable_nom: 'Responsable Dolibarr' },
    });
    httpService.put.mockReturnValue(of({ data: {} }));
    const produit = {
      id_produit_dolibarr: '42',
      numero_serie: 'SERIE-42',
    } as Produit;

    await expect(
      service.rattacherEntrepriseEtResponsableAuLot([produit], {
        entrepriseNom: 'Entreprise locale',
        responsableNom: 'Responsable local',
        dolibarrTiersId: '7',
        lotCode: 'LOT-1',
      }),
    ).resolves.toEqual({ misAJour: 1, echecs: 0 });

    expect(dolibarrApiClient.getTiers).toHaveBeenCalledWith('7');
    expect(httpService.put).toHaveBeenCalledWith(
      'https://dolibarr.test/api/index.php/products/42',
      {
        array_options: {
          options_entreprise_phaos: 'Entreprise Dolibarr',
          options_responsable_entreprise_phaos: 'Responsable Dolibarr',
          options_dolibarr_tiers_id_phaos: '7',
          options_numero_lot_phaos: 'LOT-1',
        },
      },
      expect.any(Object),
    );
  });

  it('retourne le stock réel calculé par Dolibarr', async () => {
    httpService.get.mockReturnValue(of({ data: { stock_reel: '18' } }));

    await expect(service.recupererStockProduit('42')).resolves.toBe(18);
    expect(httpService.get).toHaveBeenCalledWith(
      'https://dolibarr.test/api/index.php/products/42',
      expect.any(Object),
    );
  });

  it('accepte un ID Dolibarr numérique renvoyé directement', async () => {
    httpService.post.mockReturnValue(of({ data: 2, status: 200 }));

    await expect(
      service.envoyerFicheProduit({
        numero_serie: 'SERIE-2',
        modele: 'Modèle test',
      } as Produit),
    ).resolves.toEqual({ id_dolibarr: '2', ref: 'SERIE-2' });
  });

  it('accepte un ID Dolibarr brut sous forme de chaîne numérique', async () => {
    httpService.post.mockReturnValue(of({ data: '3', status: 200 }));

    await expect(
      service.envoyerFicheProduit({
        numero_serie: 'SERIE-3',
        modele: 'Modèle test',
      } as Produit),
    ).resolves.toEqual({ id_dolibarr: '3', ref: 'SERIE-3' });
  });

  it('rejette une réponse de création sans ID numérique valide', async () => {
    httpService.post.mockReturnValue(of({ data: 'created', status: 200 }));

    await expect(
      service.envoyerFicheProduit({
        numero_serie: 'SERIE-INVALID',
        modele: 'Modèle test',
      } as Produit),
    ).rejects.toThrow('n’a pas retourné d’identifiant numérique valide');
  });

  it('signale explicitement une indisponibilité de Dolibarr pour le stock', async () => {
    httpService.get.mockReturnValue(
      throwError(() => new Error('Dolibarr indisponible')),
    );

    await expect(
      service.recupererStockProduit('42'),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('supprime une fiche Dolibarr par son identifiant', async () => {
    dolibarrApiClient.delete.mockResolvedValue(undefined);

    await expect(service.supprimerFicheProduit('42')).resolves.toBeUndefined();
    expect(dolibarrApiClient.delete).toHaveBeenCalledWith('/products/42');
  });

  it('n’ajoute pas un second /api/index.php lors de la création d’un produit', async () => {
    configService.get.mockImplementation((key: string) =>
      key === 'dolibarr.apiUrl'
        ? 'https://dolibarr.test/api/index.php/'
        : 'api-key',
    );
    httpService.post.mockReturnValue(of({ data: { id: 42 } }));
    const directService = new DolibarrService(
      httpService as unknown as HttpService,
      configService as unknown as ConfigService,
    );

    await directService.envoyerFicheProduit({
      numero_serie: 'SERIE-42',
      modele: 'Modèle test',
    } as Produit);

    expect(httpService.post).toHaveBeenCalledWith(
      'https://dolibarr.test/api/index.php/products',
      expect.objectContaining({ ref: 'SERIE-42' }),
      expect.any(Object),
    );
  });
});
