import { calculerDistanceHaversine } from '../src/modules/inventaire/controle-inventaire/controle-inventaire.service';
import { testCase } from './test-case';

describe('Module inventaire', () => {
  testCase('inventaire', 'calcule une distance GPS et traite les coordonnées identiques', () => {
    const distance = calculerDistanceHaversine(-18.8792, 47.5079, -18.8792, 47.5079);
    const distanceAntananarivoToToamasina = calculerDistanceHaversine(
      -18.8792,
      47.5079,
      -18.1492,
      49.4023,
    );

    expect(distance).toBe(0);
    expect(distanceAntananarivoToToamasina).toBeGreaterThan(200_000);
    expect(distanceAntananarivoToToamasina).toBeLessThan(220_000);
  });
});
