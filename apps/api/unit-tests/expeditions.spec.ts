import { ExpeditionsListener } from '../src/modules/expeditions/expeditions.listener';
import { testCase } from './test-case';

describe('Module expeditions', () => {
  testCase('expeditions', 'crée une notification traçable pour un brouillon de livraison', () => {
    const listener = new ExpeditionsListener();

    listener.handleLivraisonBrouillonCree({
      expeditionId: 'exp-1',
      commandeId: 'cmd-1',
      referenceDolibarr: 'CMD-42',
      bonCommandeRef: 'BC-42',
      bonLivraisonRef: 'BL-42',
      bonLivraisonUrl: null,
      quantiteLivree: 5,
      quantiteBrouillonDeduction: 2,
      dateLivraison: new Date('2026-04-12T10:00:00.000Z'),
      dolibarrNotifie: false,
      dolibarrEnFileAttente: true,
    });

    expect(listener.listerNotificationsSuperadmin()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          expeditionId: 'exp-1',
          commandeId: 'cmd-1',
          referenceDolibarr: 'CMD-42',
          bonLivraisonRef: 'BL-42',
          quantiteBrouillonDeduction: 2,
        }),
      ]),
    );
  });
});
