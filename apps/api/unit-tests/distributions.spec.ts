import { BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { DistributionsService } from '../src/modules/distributions/distributions.service';
import {
  CanalDistribution,
  Distribution,
} from '../src/modules/distributions/entities/distribution.entity/distribution.entity';
import { Beneficiaire } from '../src/modules/beneficiaires/entities/beneficiaire.entity';
import { Entrepot } from '../src/modules/entrepots/entities/entrepot.entity';
import { PiecePreuve } from '../src/modules/inventaire/entities/piece-preuve.entity';
import { Produit, StatutStock } from '../src/modules/products/entities/produit.entity';
import { Projet } from '../src/modules/projets/entities/projet.entity';
import { CodeQR, StatutCodeQr } from '../src/modules/qr/entities/code-qr.entity';
import { testCase } from './test-case';

describe('Module distributions', () => {
  testCase('distributions', 'exige une preuve valide avant toute écriture', async () => {
    const dataSource = { transaction: jest.fn() } as unknown as DataSource;
    const service = new DistributionsService(
      dataSource,
      { emit: jest.fn() } as unknown as EventEmitter2,
    );

    await expect(
      service.creer(
        {
          produit_id: 'produit-1',
          projet_id: 'projet-1',
          canal: CanalDistribution.GRATUIT,
          date_capture_appareil: '2026-04-12T10:00:00.000Z',
          latitude: -18.9,
          longitude: 47.5,
        } as never,
        [],
        { id: 'agent-1' } as never,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  testCase('distributions', 'retourne les mouvements avec produit et preuves associés', async () => {
    const mouvement = {
      id: 'distribution-1',
      produit: { numero_serie: 'PM01-001' },
      piecesPreuve: [{ url_fichier: '/preuves/livraison.jpg' }],
    };
    const queryBuilder = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([mouvement]),
    };
    const dataSource = {
      getRepository: jest.fn(() => ({
        createQueryBuilder: jest.fn(() => queryBuilder),
      })),
    } as unknown as DataSource;
    const service = new DistributionsService(
      dataSource,
      { emit: jest.fn() } as unknown as EventEmitter2,
    );

    const mouvements = await service.lister({
      canal: CanalDistribution.GRATUIT,
      region: 'Analamanga',
    });

    expect(queryBuilder.andWhere).toHaveBeenCalledTimes(2);
    expect(mouvements).toEqual([mouvement]);
  });

  testCase('distributions', 'enregistre le mouvement, la preuve GPS et le rattachement au ménage', async () => {
    const produit = {
      id: 'produit-1',
      numero_serie: 'PM01-001',
      code_qr_id: 'qr-1',
      statut_stock: StatutStock.EN_STOCK,
      entrepot_id: 'ent-1',
      lotProduit: { id_entreprise_ref: 'org-1' },
    };
    const qr = { id: 'qr-1', produit_id: 'produit-1', statut: StatutCodeQr.ACTIVE };
    const projet = {
      id: 'projet-1',
      titre: 'Projet pilote',
      regions: ['Analamanga'],
      bailleur: { name: 'Bailleur A' },
    };
    const menage = {
      id: 'menage-1',
      projet_id: 'projet-1',
      anarana_sy_fanampiny_loham_pianakaviana: 'Razanakoto Jean',
      faritra: 'Analamanga',
      distrika: 'Antananarivo',
      kaominina: 'Antananarivo',
      fokontany: 'Isoraka',
      statut_achat: 'non_validee',
      achat_validee: false,
    };
    const produitQuery = {
      where: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(produit),
    };
    const qrQuery = {
      where: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(qr),
    };
    const entrepotQuery = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const produitRepository = {
      findOne: jest.fn().mockResolvedValue(produit),
      createQueryBuilder: jest.fn(() => produitQuery),
      save: jest.fn().mockResolvedValue(produit),
    };
    const qrRepository = {
      createQueryBuilder: jest.fn(() => qrQuery),
      save: jest.fn().mockResolvedValue(qr),
    };
    const projetRepository = {
      findOne: jest.fn().mockResolvedValue(projet),
      save: jest.fn().mockResolvedValue(projet),
    };
    const menageRepository = {
      findOne: jest.fn().mockResolvedValue(menage),
      save: jest.fn().mockResolvedValue(menage),
    };
    const entrepotRepository = {
      createQueryBuilder: jest.fn(() => entrepotQuery),
    };
    const repositories = new Map<Function, unknown>([
      [Produit, produitRepository],
      [CodeQR, qrRepository],
      [Projet, projetRepository],
      [Beneficiaire, menageRepository],
      [Entrepot, entrepotRepository],
    ]);
    const manager = {
      getRepository: jest.fn((entity: Function) => repositories.get(entity)),
      create: jest.fn((_entity: Function, value: Record<string, unknown>) => ({ ...value })),
      save: jest.fn(async (entity: Function, value: Record<string, unknown>) =>
        entity === Distribution ? { ...value, id: 'distribution-1' } : value,
      ),
    };
    const dataSource = {
      transaction: jest.fn(
        async (operation: (transactionManager: typeof manager) => unknown) =>
          operation(manager),
      ),
    } as unknown as DataSource;
    const eventEmitter = { emit: jest.fn() };
    const service = new DistributionsService(
      dataSource,
      eventEmitter as unknown as EventEmitter2,
    );
    Reflect.set(
      service,
      'persisterFichier',
      jest.fn().mockResolvedValue({
        nom: 'preuve.png',
        chemin: 'mock://preuve.png',
        url: '/uploads/preuves/preuve.png',
        typeMime: 'image/png',
      }),
    );

    const resultat = await service.creer(
      {
        numero_serie: 'PM01-001',
        projet_id: 'projet-1',
        menage_id: 'menage-1',
        canal: CanalDistribution.GRATUIT,
        latitude: -18.9,
        longitude: 47.5,
        date_capture_appareil: new Date().toISOString(),
      } as never,
      [{ buffer: Buffer.from('preuve'), mimetype: 'image/png' } as never],
      {
        id: 'agent-1',
        role: 'SUPERADMIN',
        firstName: 'Agent',
        lastName: 'Terrain',
      } as never,
    );

    expect(resultat).toMatchObject({
      id: 'distribution-1',
      produit_id: 'produit-1',
      latitude: -18.9,
      longitude: 47.5,
      piecesPreuve: [{ url_fichier: '/uploads/preuves/preuve.png' }],
    });
    expect(produit.statut_stock).toBe(StatutStock.DISTRIBUE);
    expect(qr.statut).toBe(StatutCodeQr.DISTRIBUE);
    expect(menage).toMatchObject({
      achat_validee: true,
      produit_id: 'produit-1',
      distribution_id: 'distribution-1',
      projet_id: 'projet-1',
    });
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'distribution.confirmed',
      expect.objectContaining({
        distribution_id: 'distribution-1',
        produit_id: 'produit-1',
        acteur_id: 'agent-1',
      }),
    );
  });
});
