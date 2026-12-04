import { Alerte } from '../src/modules/alertes/entities/alerte.entity';
import { testCase } from './test-case';

describe('Module alertes', () => {
  testCase('alertes', 'clôture une alerte en conservant les données d’arbitrage', () => {
    const alerte = new Alerte();
    alerte.metadata = { origine: 'transfert' };
    const dateResolution = new Date('2026-04-12T10:00:00.000Z');

    alerte.marquerCommeTraite({
      procesVerbal: 'PV-42',
      traitePar: 'superadmin-1',
      dateResolution,
    });

    expect(alerte.statut).toBe('resolue');
    expect(alerte.date_resolution).toBe(dateResolution);
    expect(alerte.metadata).toMatchObject({
      origine: 'transfert',
      statutArbitrage: 'REGULARISE',
      procesVerbalRegularisation: 'PV-42',
      traitePar: 'superadmin-1',
    });
  });

  testCase('alertes', 'maintient un transfert bloqué en litige actif', () => {
    const alerte = new Alerte();
    alerte.statut = 'en_cours';

    alerte.maintenirAlerteActiveEnLitige({
      justificationBlocage: 'Écart non résolu',
      traitePar: 'superadmin-1',
    });

    expect(alerte.statut).toBe('en_cours');
    expect(alerte.gravite).toBe('grave');
    expect(alerte.couleur).toBe('rouge');
    expect(alerte.notification_superadmin_envoyee).toBe(true);
    expect(alerte.metadata).toMatchObject({
      statutArbitrage: 'BLOQUE_EN_LITIGE',
      contentieuxActif: true,
    });
  });
});
