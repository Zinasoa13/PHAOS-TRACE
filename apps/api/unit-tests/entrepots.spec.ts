import { EntrepotsService } from '../src/modules/entrepots/entrepots/entrepots.service';
import { StatutStock } from '../src/modules/products/entities/produit.entity';
import { testCase } from './test-case';

describe('Module entrepots', () => {
  testCase('entrepots', 'agrège le stock et les unités en transit par entrepôt', async () => {
    const entrepots = [{ id: 'ent-1', nom: 'Dépôt central' }];
    const produits = [
      {
        entrepot_id: 'ent-1',
        statut_stock: StatutStock.EN_TRANSIT,
        unites: 3,
        unites_en_transit: 2,
      },
      {
        entrepot_id: 'ent-1',
        statut_stock: StatutStock.EN_STOCK,
        unites: 4,
        unites_en_transit: 0,
      },
    ];
    const service = new EntrepotsService(
      { find: jest.fn().mockResolvedValue(entrepots) } as never,
      { find: jest.fn().mockResolvedValue(produits) } as never,
    );

    const resultat = await service.obtenirCompteurUnitesEnTransit();

    expect(resultat.totalUnitesEnTransit).toBe(3);
    expect(resultat.parEntrepot).toEqual([
      {
        entrepotId: 'ent-1',
        entrepotNom: 'Dépôt central',
        unitesEnTransit: 3,
        unitesEnStock: 4,
        unitesReservees: 0,
      },
    ]);
  });
});
