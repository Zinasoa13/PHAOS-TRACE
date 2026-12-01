import { ConflictException, NotFoundException } from '@nestjs/common';
import { Abonnement } from './entities/abonnement.entity';
import {
  DUREE_ABONNEMENT_JOURS,
  MS_PAR_JOUR,
  StatutAbonnement,
  calculerDateExpirationAbonnement,
  calculerPourcentageRestantAbonnement,
} from './enums/statut-abonnement.enum';
import { AbonnementsService } from './abonnements/abonnements.service';

jest.mock('./abonnements.repository', () => ({
  AbonnementsRepository: jest.fn(),
}));

describe('Abonnements - Tâche 1.1 (Modèle, règles 30 jours et Service)', () => {
  describe('StatutAbonnement & règles de calcul', () => {
    it('définit les trois statuts attendus', () => {
      expect(StatutAbonnement.ACTIF).toBe('actif');
      expect(StatutAbonnement.EXPIRE).toBe('expire');
      expect(StatutAbonnement.SUSPENDU).toBe('suspendu');
      expect(DUREE_ABONNEMENT_JOURS).toBe(30);
    });

    it('calcule la date d’expiration à date_debut + 30 jours', () => {
      const debut = new Date('2026-06-01T10:00:00.000Z');
      const expiration = calculerDateExpirationAbonnement(debut);
      expect(expiration.getTime() - debut.getTime()).toBe(30 * MS_PAR_JOUR);
      expect(expiration.toISOString()).toBe('2026-07-01T10:00:00.000Z');
    });

    it('calcule correctement le pourcentage restant entre 100% et 0%', () => {
      const debut = new Date('2026-06-01T00:00:00.000Z');
      const expiration = calculerDateExpirationAbonnement(debut);

      expect(calculerPourcentageRestantAbonnement(debut, expiration, debut)).toBe(100);

      const miParcours = new Date(debut.getTime() + 15 * MS_PAR_JOUR);
      expect(calculerPourcentageRestantAbonnement(debut, expiration, miParcours)).toBe(50);

      expect(calculerPourcentageRestantAbonnement(debut, expiration, expiration)).toBe(0);

      const apres = new Date(expiration.getTime() + 2 * MS_PAR_JOUR);
      expect(calculerPourcentageRestantAbonnement(debut, expiration, apres)).toBe(0);
    });
  });

  describe('Entité Abonnement', () => {
    it('initialise un cycle de 30 jours et actualise son expiration', () => {
      const abonnement = new Abonnement();
      abonnement.utilisateur_id = 'user-1';
      const debut = new Date('2026-05-01T08:00:00.000Z');

      abonnement.activerCycle30Jours(debut);

      expect(abonnement.statut).toBe(StatutAbonnement.ACTIF);
      expect(abonnement.date_expiration.toISOString()).toBe('2026-05-31T08:00:00.000Z');
      expect(abonnement.pourcentage_restant).toBe(100);
      expect(abonnement.estActifEtValide(new Date(debut.getTime() + 10 * MS_PAR_JOUR))).toBe(true);

      const dateDepassee = new Date(debut.getTime() + 31 * MS_PAR_JOUR);
      abonnement.actualiserEtatEtPourcentage(dateDepassee);

      expect(abonnement.statut).toBe(StatutAbonnement.EXPIRE);
      expect(abonnement.pourcentage_restant).toBe(0);
      expect(abonnement.estActifEtValide(dateDepassee)).toBe(false);
    });

    it('initialise date_expiration (+30 jours) avant insertion si absente', () => {
      const abonnement = new Abonnement();
      abonnement.date_debut = new Date('2026-08-01T00:00:00.000Z');
      abonnement.initialiserCycleAvantInsertion();

      expect(abonnement.date_expiration.toISOString()).toBe('2026-08-31T00:00:00.000Z');
      expect(abonnement.pourcentage_restant).toBe(100);
    });
  });

  describe('AbonnementsService', () => {
    const mockRepo = {
      findById: jest.fn(),
      findByUtilisateurId: jest.fn(),
      findActifByUtilisateurId: jest.fn(),
      findAll: jest.fn(),
      createForUtilisateur: jest.fn(),
      updateStatut: jest.fn(),
      findExpiringBefore: jest.fn(),
      save: jest.fn(),
    };

    let service: AbonnementsService;

    beforeEach(() => {
      jest.clearAllMocks();
      service = new AbonnementsService(mockRepo as any);
    });

    it('crée un abonnement si aucun n’existe encore pour l’utilisateur', async () => {
      const created = new Abonnement();
      created.id = 'abo-1';
      created.utilisateur_id = 'user-1';
      created.activerCycle30Jours(new Date('2026-09-01T00:00:00.000Z'));

      mockRepo.findByUtilisateurId.mockResolvedValue(null);
      mockRepo.createForUtilisateur.mockResolvedValue(created);

      const res = await service.createForUtilisateur({ utilisateurId: 'user-1' });
      expect(res).toBe(created);
      expect(mockRepo.createForUtilisateur).toHaveBeenCalledWith({ utilisateurId: 'user-1' });
    });

    it('rejette createForUtilisateur en ConflictException si un abonnement existe déjà', async () => {
      mockRepo.findByUtilisateurId.mockResolvedValue(new Abonnement());

      await expect(
        service.createForUtilisateur({ utilisateurId: 'user-1' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejette findById et updateStatut en NotFoundException si introuvable', async () => {
      mockRepo.findById.mockResolvedValue(null);
      mockRepo.updateStatut.mockResolvedValue(null);

      await expect(service.findById('missing')).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.updateStatut('missing', StatutAbonnement.SUSPENDU),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('retourne null dans findActifByUtilisateurId si la date d’expiration est dépassée', async () => {
      const expired = new Abonnement();
      expired.statut = StatutAbonnement.ACTIF;
      expired.date_debut = new Date(Date.now() - 40 * MS_PAR_JOUR);
      expired.date_expiration = new Date(Date.now() - 10 * MS_PAR_JOUR);

      mockRepo.findActifByUtilisateurId.mockResolvedValue(expired);

      const res = await service.findActifByUtilisateurId('user-1');
      expect(res).toBeNull();
    });
  });
});
