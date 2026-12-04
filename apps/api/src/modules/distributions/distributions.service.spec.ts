jest.mock('@nestjs/event-emitter', () => ({
  EventEmitter2: class EventEmitter2 {},
}));

import { DistributionsService } from './distributions.service';

describe('DistributionsService - ménages disponibles', () => {
  it('retourne tous les ménages avec les champs utiles au formulaire mobile', async () => {
    const menage = {
      id: 'menage-1',
      anarana_sy_fanampiny_loham_pianakaviana: 'Rabe Jean',
      nom_chef_menage: 'Rabe Jean',
      cin: '123456789012',
      telephone: '0340000000',
      numero_serie: 'MEN-01',
      faritra: 'Analamanga',
      distrika: 'Antananarivo',
      kaominina: 'Ambohidratrimo',
      fokontany: 'Anosiala',
      adresse: 'Lot A1',
      nombre_personnes: 5,
      nombre_adultes: 3,
      nombre_enfants: 2,
      projet_id: null,
      distribution_id: null,
      achat_validee: false,
      projet: null,
      distribution: null,
    };
    const find = jest.fn().mockResolvedValue([menage]);
    const service = Object.create(
      DistributionsService.prototype,
    ) as DistributionsService;
    Object.assign(service, {
      dataSource: {
        getRepository: jest.fn().mockReturnValue({ find }),
      },
    });

    const result = await service.listerMenagesDisponibles();

    expect(find).toHaveBeenCalledWith({
      where: {},
      relations: { projet: true, distribution: true },
      order: { date_creation: 'DESC' },
    });
    expect(result[0]).toMatchObject({
      id: 'menage-1',
      nom_complet: 'Rabe Jean',
      cin: '123456789012',
      telephone: '0340000000',
      region: 'Analamanga',
      localite: 'Anosiala',
      adresse: 'Lot A1',
      nombre_personnes: 5,
      nombre_adultes: 3,
      nombre_enfants: 2,
    });
  });
});
