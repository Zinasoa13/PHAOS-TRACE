import {
  estTransitionTransfertAutorisee,
  StatutTransfert,
} from '../src/modules/transferts/enums/statut-transfert.enum';
import { TransfertsService } from '../src/modules/transferts/transferts.service';
import { testCase } from './test-case';

describe('Module transferts', () => {
  testCase('transferts', 'détecte le volume et le sens d’un écart réceptionné', () => {
    const service = new TransfertsService(
      null!,
      null!,
      null!,
      null!,
      null!,
      null!,
      null!,
    );
    const resultat = service.detecterEcartTransfert({
      quantite_expediee: 10,
      quantite_recue: 7,
    } as never);

    expect(resultat).toMatchObject({
      ecart: -3,
      delta: 3,
      sens: 'manquant',
      manquant: 3,
      excedentaire: 0,
    });
  });

  testCase('transferts', 'respecte la machine à états du transfert', () => {
    expect(
      estTransitionTransfertAutorisee(
        StatutTransfert.EN_TRANSIT,
        StatutTransfert.RECEPTION_BROUILLON,
      ),
    ).toBe(true);
    expect(
      estTransitionTransfertAutorisee(
        StatutTransfert.INITIE,
        StatutTransfert.VALIDE,
      ),
    ).toBe(false);
  });
});
