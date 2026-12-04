import { CommandesService } from '../src/modules/commandes/commandes/commandes.service';
import { StatutStock } from '../src/modules/products/entities/produit.entity';
import { testCase } from './test-case';

describe('Module commandes', () => {
  testCase('commandes', 'calcule les unités mises en transit sans double comptage', () => {
    const service = new CommandesService(
      null!,
      null!,
      null!,
      null!,
      null!,
      null!,
    );
    const commande = {
      produitsReserves: [
        {
          quantite_reservee: 3,
          produit: {
            statut_stock: StatutStock.EN_TRANSIT,
            unites_en_transit: 2,
          },
        },
        {
          quantite_reservee: 2,
          produit: {
            statut_stock: StatutStock.EN_STOCK,
            unites_en_transit: 4,
          },
        },
        { quantite_reservee: 5, produit: null },
      ],
    };

    expect(service['calculerUnitesEnTransit'](commande as never)).toBe(7);
  });
});
