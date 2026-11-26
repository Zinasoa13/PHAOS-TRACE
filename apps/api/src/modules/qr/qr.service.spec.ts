import { NotFoundException } from '@nestjs/common';
import { StatutCodeQr } from './entities/code-qr.entity/code-qr.entity';
import { Produit } from '../products/entities/produit.entity';
import { QrService } from './qr.service';

describe('QrService (Tâche 3.2)', () => {
  let service: QrService;
  let codeQrRepository: any;
  let produitRepository: any;
  let qrCodeGeneratorService: any;
  let qrStorageService: any;
  let dataSource: any;

  beforeEach(() => {
    codeQrRepository = {
      create: jest.fn((entity: unknown) => entity),
      save: jest.fn(),
    };
    produitRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
    };
    qrCodeGeneratorService = {
      genererQrCodeComplet: jest.fn(),
    };
    qrStorageService = {
      sauvegarderImage: jest.fn(),
      lireImage: jest.fn(),
    };
    dataSource = {
      transaction: jest.fn(),
    };

    service = new QrService(
      codeQrRepository,
      produitRepository,
      qrCodeGeneratorService,
      qrStorageService,
      dataSource,
    );
  });

  it('devrait être défini', () => {
    expect(service).toBeDefined();
  });

  describe('Génération et persistance par lot', () => {
    it('devrait générer, stocker, puis insérer en lot un QR code avec le statut initial "non-attribue"', async () => {
      const produit = {
        id: 'produkt-uuid-0001',
        numero_serie: 'PHS-2026-FBA-000042',
      } as Produit;

      produitRepository.find.mockResolvedValue([produit]);
      qrCodeGeneratorService.genererQrCodeComplet.mockResolvedValue({
        numero_serie: 'PHS-2026-FBA-000042',
        signature: 'a'.repeat(32),
        payload: 'https://trace.phaos.org/v/PHS-2026-FBA-000042?s=abc&t=123',
        png_buffer: Buffer.from('fake-png'),
        svg_string: '<svg></svg>',
        niveau_correction: 'H',
        largeur_px: 1024,
        date_generation: new Date(),
      });
      qrStorageService.sauvegarderImage.mockResolvedValue(
        'https://trace.phaos.org/api/v1/qrcodes/images/QR-PHS-2026-FBA-000042.png',
      );
      dataSource.transaction.mockImplementation(async (cb: any) => {
        const manager = { getRepository: () => codeQrRepository };
        return cb(manager);
      });
      codeQrRepository.save.mockResolvedValue([
        {
          id: 'qrcode-uuid-0001',
          code: 'QR-PHS-2026-FBA-000042',
          url_image: 'https://trace.phaos.org/api/v1/qrcodes/images/QR-PHS-2026-FBA-000042.png',
          statut: StatutCodeQr.NON_ATTRIBUE,
          date_generation: new Date(),
          date_activation: undefined,
          produit_id: 'produkt-uuid-0001',
        },
      ]);

      const resultat = await service.genererBatch(['PHS-2026-FBA-000042']);

      expect(qrCodeGeneratorService.genererQrCodeComplet).toHaveBeenCalledWith(
        'PHS-2026-FBA-000042',
      );
      expect(qrStorageService.sauvegarderImage).toHaveBeenCalledTimes(1);
      expect(codeQrRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'QR-PHS-2026-FBA-000042',
          url_image: 'https://trace.phaos.org/api/v1/qrcodes/images/QR-PHS-2026-FBA-000042.png',
          statut: StatutCodeQr.NON_ATTRIBUE,
          produit_id: 'produkt-uuid-0001',
        }),
      );
      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(codeQrRepository.save).toHaveBeenCalledTimes(1);
      expect(resultat.nombres_generes).toBe(1);
    });

    it('devrait insérer le lot complet de QR codes dans une seule transaction', async () => {
      const produit = {
        id: 'produkt-uuid-0002',
        numero_serie: 'PHS-2026-FBA-000043',
      } as Produit;

      produitRepository.find.mockResolvedValue([produit]);
      qrCodeGeneratorService.genererQrCodeComplet.mockResolvedValue({
        png_buffer: Buffer.from('fake-png'),
      } as any);
      qrStorageService.sauvegarderImage.mockResolvedValue('url-image');
      dataSource.transaction.mockImplementation(async (cb: any) => {
        const manager = { getRepository: () => codeQrRepository };
        return cb(manager);
      });
      codeQrRepository.save.mockResolvedValue([]);

      await service.genererBatch(['PHS-2026-FBA-000043']);

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(codeQrRepository.save).toHaveBeenCalledTimes(1);
    });

    it('devrait utiliser le statut initial "non-attribue" pour chaque QR code créé', async () => {
      const produit = {
        id: 'produkt-uuid-0003',
        numero_serie: 'PHS-2026-FBA-000044',
      } as Produit;

      produitRepository.find.mockResolvedValue([produit]);
      qrCodeGeneratorService.genererQrCodeComplet.mockResolvedValue({
        png_buffer: Buffer.from('fake-png'),
      } as any);
      qrStorageService.sauvegarderImage.mockResolvedValue('url-image');
      dataSource.transaction.mockImplementation(async (cb: any) => {
        const manager = { getRepository: () => codeQrRepository };
        return cb(manager);
      });
      codeQrRepository.create.mockImplementation((v: unknown) => v);
      codeQrRepository.save.mockResolvedValue([
        { code: 'QR-PHS-2026-FBA-000044', statut: StatutCodeQr.NON_ATTRIBUE },
      ]);

      await service.genererBatch(['PHS-2026-FBA-000044']);

      expect(codeQrRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ statut: StatutCodeQr.NON_ATTRIBUE }),
      );
    });

    it('devrait renvoyer un résultat vide sans transaction pour une liste vide', async () => {
      const resultat = await service.genererBatch([]);

      expect(resultat.nombres_generes).toBe(0);
      expect(resultat.qrcodes).toEqual([]);
      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(produitRepository.find).not.toHaveBeenCalled();
    });

    it('devrait signaler les numéros de série inconnus', async () => {
      produitRepository.find.mockResolvedValue([]);

      const resultat = await service.genererBatch(['PHS-2026-FBA-000045']);

      expect(resultat.nombres_inconnus).toEqual(['PHS-2026-FBA-000045']);
      expect(resultat.nombres_generes).toBe(0);
    });
  });

  describe('Génération et persistance unitaire', () => {
    it('devrait lever une NotFoundException si le produit est introuvable', async () => {
      produitRepository.findOne.mockResolvedValue(null);

      await expect(
        service.genererEtPersisterUnitaire('PHS-2026-FBA-000046'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
