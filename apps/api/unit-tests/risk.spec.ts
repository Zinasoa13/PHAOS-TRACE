import { RiskService } from '../src/modules/risk/risk/risk.service';
import { testCase } from './test-case';

describe('Module risk', () => {
  testCase('risk', 'évalue un écart manquant important comme un risque rouge', async () => {
    const resultat = await new RiskService().evaluerRisqueEcartTransfert({
      source: 'ECART_TRANSFERT',
      transfert_id: 'transfert-1',
      delta: 6,
      sens: 'manquant',
    });

    expect(resultat).toMatchObject({
      scoreRisque: 75,
      couleur: 'rouge',
      niveau: 'majeur',
    });
    expect(resultat.detail).toContain('6 unité(s) manquante(s)');
  });

  testCase('risk', 'retourne un risque nul lorsque les quantités sont conformes', async () => {
    await expect(
      new RiskService().evaluerRisqueEcartTransfert({
        source: 'ECART_TRANSFERT',
        delta: 0,
      }),
    ).resolves.toMatchObject({
      scoreRisque: 0,
      couleur: 'vert',
      niveau: 'faible',
    });
  });
});
