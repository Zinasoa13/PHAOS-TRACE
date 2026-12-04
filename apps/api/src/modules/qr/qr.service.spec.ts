jest.mock('./label-pdf/label-pdf.service', () => ({
  LabelPdfService: class LabelPdfService {},
}));

jest.mock('./alerte-anomalie/alerte-anomalie.service', () => ({
  AlerteAnomalieService: class AlerteAnomalieService {},
}));

jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
  InjectDataSource: () => () => undefined,
}));

import { NotFoundException } from '@nestjs/common';

import { StatutCodeQr } from './entities/code-qr.entity';
import {
  Produit,
  StatutConformite,
  StatutStock,
} from '../products/entities/produit.entity';
import { QrService } from './qr.service';

describe('QrService (Tâches 3.2, 3.4, 4.3 et 4.4)', () => {
  let service: QrService;
  let codeQrRepository: any;
  let produitRepository: any;
  let qrCodeGeneratorService: any;
  let qrStorageService: any;
  let labelPdfService: any;
  let alerteAnomalieService: any;
  let dataSource: any;

  beforeEach(() => {
    codeQrRepository = {
      create: jest.fn((entity: unknown) => entity),
      save: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    produitRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      save: jest.fn(),
      update: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    qrCodeGeneratorService = {
      genererQrCodeComplet: jest.fn(),
      genererPayload: jest.fn(),
    };

    qrStorageService = {
      sauvegarderImage: jest.fn(),
      lireImage: jest.fn(),
    };

    labelPdfService = {
      genererPlancheEtiquettes: jest.fn(),
    };

    alerteAnomalieService = {
      declencherAlerte: jest.fn(),
      marquerRegenerationEnCours: jest.fn(),
      enregistrerAudit: jest.fn(),
    };

    dataSource = {
      transaction: jest.fn(),
    };

    service = new QrService(
      codeQrRepository,
      produitRepository,
      qrCodeGeneratorService,
      qrStorageService,
      labelPdfService,
      alerteAnomalieService,
      dataSource,
    );
  });

  // ---------------------------------------------------------------------------
  // Test de création du service
  // ---------------------------------------------------------------------------

  it('devrait être défini', () => {
    expect(service).toBeDefined();
  });

  // ---------------------------------------------------------------------------
  // Tâche 3.2 — Génération et persistance par lot
  // ---------------------------------------------------------------------------

  describe('Génération et persistance par lot', () => {
    it('prépare un QR code unique par série sans persister', async () => {
      qrCodeGeneratorService.genererPayload.mockImplementation(
        (numeroSerie: string) => ({ payload: `https://trace.test/${numeroSerie}` }),
      );

      const resultat = await service.previsualiserBatch(
        ['PHS-2026-FBA-000042', 'PHS-2026-FBA-000043'],
        'LOT-2026-001',
      );

      expect(resultat.reference_lot).toBe('LOT-2026-001');
      expect(resultat.qrcodes).toHaveLength(2);
      expect(new Set(resultat.qrcodes.map((qr) => qr.code)).size).toBe(2);
      expect(resultat.qrcodes.map((qr) => qr.numero_serie)).toEqual([
        'PHS-2026-FBA-000042',
        'PHS-2026-FBA-000043',
      ]);
      expect(qrCodeGeneratorService.genererPayload).toHaveBeenCalledTimes(2);
      expect(produitRepository.find).not.toHaveBeenCalled();
      expect(qrStorageService.sauvegarderImage).not.toHaveBeenCalled();
      expect(codeQrRepository.save).not.toHaveBeenCalled();
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('rejette les numéros de série répétés dans un lot', async () => {
      await expect(
        service.previsualiserBatch(
          ['PHS-2026-FBA-000042', 'PHS-2026-FBA-000042'],
          'LOT-2026-001',
        ),
      ).rejects.toThrow('Un numéro de série ne peut apparaître qu’une seule fois');
      expect(qrCodeGeneratorService.genererPayload).not.toHaveBeenCalled();
    });

    it('refuse un code déjà présent en base', async () => {
      const codeExistant = 'QR-PHS2026FBA000042-00000000-0000-4000-8000-000000000001';
      jest.spyOn(service as any, 'genererCodeQr').mockReturnValue(codeExistant);
      codeQrRepository.find.mockResolvedValue([{ code: codeExistant }]);
      qrCodeGeneratorService.genererPayload.mockReturnValue({
        payload: 'https://trace.test/PHS-2026-FBA-000042',
      });

      await expect(
        service.previsualiserBatch(['PHS-2026-FBA-000042'], 'LOT-2026-001'),
      ).rejects.toThrow('Un code QR généré existe déjà');
      expect(codeQrRepository.save).not.toHaveBeenCalled();
    });

    it('devrait générer, stocker puis insérer un QR code avec le statut non-attribué', async () => {
      const produit = {
        id: 'produkt-uuid-0001',
        numero_serie: 'PHS-2026-FBA-000042',
      } as Produit;

      const urlImage =
        'https://trace.phaos.org/api/v1/qrcodes/images/QR-PHS-2026-FBA-000042';

      produitRepository.find.mockResolvedValue([produit]);

      qrCodeGeneratorService.genererQrCodeComplet.mockResolvedValue({
        numero_serie: 'PHS-2026-FBA-000042',
        signature: 'a'.repeat(32),
        payload:
          'https://trace.phaos.org/v/PHS-2026-FBA-000042?s=abc&t=123',
        png_buffer: Buffer.from('fake-png'),
        svg_string: '<svg></svg>',
        niveau_correction: 'H',
        largeur_px: 1024,
        date_generation: new Date(),
      });

      qrStorageService.sauvegarderImage.mockResolvedValue(urlImage);

      dataSource.transaction.mockImplementation(async (callback: any) => {
        const manager = {
          getRepository: jest.fn(() => codeQrRepository),
        };

        return callback(manager);
      });

      codeQrRepository.save.mockResolvedValue([
        {
          id: 'qrcode-uuid-0001',
          code: 'QR-PHS-2026-FBA-000042',
          url_image: urlImage,
          statut: StatutCodeQr.NON_ATTRIBUE,
          date_generation: new Date(),
          date_activation: undefined,
          produit_id: 'produkt-uuid-0001',
        },
      ]);

      const resultat = await service.genererBatch([
        'PHS-2026-FBA-000042',
      ]);

      expect(
        qrCodeGeneratorService.genererQrCodeComplet,
      ).toHaveBeenCalledWith('PHS-2026-FBA-000042');

      expect(qrStorageService.sauvegarderImage).toHaveBeenCalledTimes(1);

      expect(codeQrRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          code: expect.stringMatching(/^QR-PHS2026FBA000042-/),
          url_image: urlImage,
          statut: StatutCodeQr.NON_ATTRIBUE,
          produit_id: 'produkt-uuid-0001',
        }),
      );

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(codeQrRepository.save).toHaveBeenCalledTimes(1);
      expect(resultat.nombres_generes).toBe(1);
      expect(resultat.nombres_inconnus).toEqual([]);
    });

    it('devrait insérer tout le lot de QR codes dans une seule transaction', async () => {
      const produit = {
        id: 'produkt-uuid-0002',
        numero_serie: 'PHS-2026-FBA-000043',
      } as Produit;

      produitRepository.find.mockResolvedValue([produit]);

      qrCodeGeneratorService.genererQrCodeComplet.mockResolvedValue({
        png_buffer: Buffer.from('fake-png'),
      });

      qrStorageService.sauvegarderImage.mockResolvedValue('url-image');

      dataSource.transaction.mockImplementation(async (callback: any) => {
        const manager = {
          getRepository: jest.fn(() => codeQrRepository),
        };

        return callback(manager);
      });

      codeQrRepository.save.mockResolvedValue([]);

      await service.genererBatch(['PHS-2026-FBA-000043']);

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(codeQrRepository.save).toHaveBeenCalledTimes(1);
    });

    it('devrait utiliser le statut non-attribué pour chaque QR code créé', async () => {
      const produit = {
        id: 'produkt-uuid-0003',
        numero_serie: 'PHS-2026-FBA-000044',
      } as Produit;

      produitRepository.find.mockResolvedValue([produit]);

      qrCodeGeneratorService.genererQrCodeComplet.mockResolvedValue({
        png_buffer: Buffer.from('fake-png'),
      });

      qrStorageService.sauvegarderImage.mockResolvedValue('url-image');

      dataSource.transaction.mockImplementation(async (callback: any) => {
        const manager = {
          getRepository: jest.fn(() => codeQrRepository),
        };

        return callback(manager);
      });

      codeQrRepository.create.mockImplementation((entity: unknown) => entity);

      codeQrRepository.save.mockResolvedValue([
        {
          code: 'QR-PHS-2026-FBA-000044',
          statut: StatutCodeQr.NON_ATTRIBUE,
        },
      ]);

      await service.genererBatch(['PHS-2026-FBA-000044']);

      expect(codeQrRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          statut: StatutCodeQr.NON_ATTRIBUE,
        }),
      );
    });

    it('devrait retourner un résultat vide sans transaction si la liste est vide', async () => {
      const resultat = await service.genererBatch([]);

      expect(resultat.nombres_generes).toBe(0);
      expect(resultat.qrcodes).toEqual([]);
      expect(resultat.nombres_inconnus).toEqual([]);
      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(produitRepository.find).not.toHaveBeenCalled();
    });

    it('devrait signaler les numéros de série inconnus', async () => {
      produitRepository.find.mockResolvedValue([]);

      const resultat = await service.genererBatch([
        'PHS-2026-FBA-000045',
      ]);

      expect(resultat.nombres_inconnus).toEqual([
        'PHS-2026-FBA-000045',
      ]);

      expect(resultat.nombres_generes).toBe(0);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('devrait supprimer les doublons de numéros de série de la saisie', async () => {
      produitRepository.find.mockResolvedValue([]);

      const resultat = await service.genererBatch([
        'PHS-2026-FBA-000045',
        'PHS-2026-FBA-000045',
      ]);

      expect(produitRepository.find).toHaveBeenCalledTimes(1);

      expect(resultat.nombre_saisies).toBe(1);

      expect(resultat.nombres_inconnus).toEqual([
        'PHS-2026-FBA-000045',
      ]);
    });
  });

  // ---------------------------------------------------------------------------
  // Génération individuelle
  // ---------------------------------------------------------------------------

  describe('Génération individuelle', () => {
    it('devrait lever une NotFoundException si le produit est introuvable', async () => {
      produitRepository.findOne.mockResolvedValue(null);

      await expect(
        service.genererIndividuel('PHS-2026-FBA-000046'),
      ).rejects.toThrow(NotFoundException);

      expect(produitRepository.findOne).toHaveBeenCalledWith({
        where: {
          numero_serie: 'PHS-2026-FBA-000046',
        },
      });
    });

    it('devrait générer et persister un QR code individuel', async () => {
      const produit = {
        id: 'produkt-uuid-0004',
        numero_serie: 'PHS-2026-FBA-000047',
      } as Produit;

      produitRepository.findOne.mockResolvedValue(produit);

      qrCodeGeneratorService.genererQrCodeComplet.mockResolvedValue({
        png_buffer: Buffer.from('fake-png'),
      });

      qrStorageService.sauvegarderImage.mockResolvedValue('url-image');

      dataSource.transaction.mockImplementation(async (callback: any) => {
        const manager = {
          getRepository: jest.fn(() => codeQrRepository),
        };

        return callback(manager);
      });

      codeQrRepository.save.mockResolvedValue([
        {
          id: 'qrcode-uuid-0002',
          code: 'QR-PHS2026FBA000047-00000000-0000-4000-8000-000000000001',
          url_image: 'url-image',
          statut: StatutCodeQr.NON_ATTRIBUE,
          produit_id: 'produkt-uuid-0004',
        },
      ]);

      const resultat = await service.genererIndividuel(
        'PHS-2026-FBA-000047',
      );

      expect(resultat).toBeDefined();

      expect(resultat.code).toBe(
        'QR-PHS2026FBA000047-00000000-0000-4000-8000-000000000001',
      );

      expect(resultat.statut).toBe(StatutCodeQr.NON_ATTRIBUE);

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    });
  });

  // ---------------------------------------------------------------------------
  // Tâche 4.4 — Activation en masse transactionnelle et passage en stock
  // ---------------------------------------------------------------------------

  describe('Activation en masse transactionnelle (Tâche 4.4)', () => {
    it('devrait activer les QR codes et passer les produits en stock sous transaction', async () => {
      const txCodeQrRepo = {
        update: jest.fn().mockResolvedValue({ affected: 2 }),
      };
      const txProduitRepo = {
        update: jest.fn().mockResolvedValue({ affected: 2 }),
      };

      const etatBase = {
        qrStatut: StatutCodeQr.NON_ATTRIBUE,
        dateActivation: undefined as Date | undefined,
        statutStock: StatutStock.EN_ATTENTE,
        statutConformite: StatutConformite.EN_ATTENTE,
      };

      dataSource.transaction.mockImplementation(async (callback: any) => {
        const snapshot = { ...etatBase };
        const manager = {
          getRepository: jest.fn((entity: unknown) => {
            if (entity === Produit) return txProduitRepo;
            return txCodeQrRepo;
          }),
        };

        try {
          const res = await callback(manager);
          etatBase.qrStatut = StatutCodeQr.ACTIVE;
          etatBase.dateActivation = new Date();
          etatBase.statutStock = StatutStock.EN_STOCK;
          etatBase.statutConformite = StatutConformite.VALIDE;
          return res;
        } catch (err) {
          Object.assign(etatBase, snapshot);
          throw err;
        }
      });

      const ids = ['qr-uuid-1', 'qr-uuid-2'];
      const resultat = await service.activerEnMasse(ids);

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(txCodeQrRepo.update).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          statut: StatutCodeQr.ACTIVE,
          date_activation: expect.any(Date),
        }),
      );
      expect(txProduitRepo.update).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          statut_stock: StatutStock.EN_STOCK,
          statut_conformite: StatutConformite.VALIDE,
        }),
      );
      expect(etatBase.qrStatut).toBe(StatutCodeQr.ACTIVE);
      expect(etatBase.statutStock).toBe(StatutStock.EN_STOCK);
      expect(etatBase.statutConformite).toBe(StatutConformite.VALIDE);
      expect(alerteAnomalieService.enregistrerAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          nombreActives: 2,
        }),
      );
      expect(resultat).toBeDefined();
    });

    it('devrait annuler la transaction (rollback) si une erreur survient en cours de route', async () => {
      const txCodeQrRepo = {
        update: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      const txProduitRepo = {
        update: jest
          .fn()
          .mockRejectedValue(new Error('Erreur critique lors de la mise à jour stock')),
      };

      const etatBase = {
        qrStatut: StatutCodeQr.NON_ATTRIBUE,
        statutStock: StatutStock.EN_ATTENTE,
        statutConformite: StatutConformite.EN_ATTENTE,
      };

      dataSource.transaction.mockImplementation(async (callback: any) => {
        const snapshot = { ...etatBase };
        const manager = {
          getRepository: jest.fn((entity: unknown) => {
            if (entity === Produit) return txProduitRepo;
            return txCodeQrRepo;
          }),
        };

        try {
          return await callback(manager);
        } catch (err) {
          Object.assign(etatBase, snapshot);
          throw err;
        }
      });

      await expect(service.activerEnMasse(['qr-uuid-1'])).rejects.toThrow();

      expect(etatBase.qrStatut).toBe(StatutCodeQr.NON_ATTRIBUE);
      expect(etatBase.statutStock).toBe(StatutStock.EN_ATTENTE);
      expect(etatBase.statutConformite).toBe(StatutConformite.EN_ATTENTE);
      expect(alerteAnomalieService.enregistrerAudit).not.toHaveBeenCalled();
    });
  });
});