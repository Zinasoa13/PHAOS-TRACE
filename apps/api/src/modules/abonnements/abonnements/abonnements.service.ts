import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import {
  AbonnementsRepository,
  CreateAbonnementOptions,
} from '../abonnements.repository';
import { Abonnement } from '../entities/abonnement.entity';
import {
  DUREE_ABONNEMENT_JOURS,
  StatutAbonnement,
  calculerDateExpirationAbonnement,
  calculerPourcentageRestantAbonnement,
  estRoleEligibleAbonnement,
} from '../enums/statut-abonnement.enum';

export interface ActiverAbonnementInitialOptions {
  dateDebut?: Date;
  dureeJours?: number;
  manager?: EntityManager;
}

/**
 * Service métier encapsulant l'accès aux abonnements clients et les règles
 * de calcul du cycle de vie d'un mois (30 jours).
 */
@Injectable()
export class AbonnementsService {
  constructor(private readonly abonnementsRepository: AbonnementsRepository) {}

  /**
   * Indique si le rôle est soumis au cycle d'abonnement client.
   */
  estRoleEligible(roleName: string): boolean {
    return estRoleEligibleAbonnement(roleName);
  }

  /**
   * Tâche 1.2 — Initialise et active l'abonnement initial d'un mois (30 jours)
   * lors de la création d'un compte client éligible.
   * Supporte une transaction TypeORM en cours via `options.manager`.
   */
  async activerAbonnementInitial(
    utilisateurId: string,
    options?: ActiverAbonnementInitialOptions,
  ): Promise<Abonnement> {
    const dateDebut = options?.dateDebut
      ? new Date(options.dateDebut.getTime())
      : new Date();
    const dureeJours = options?.dureeJours ?? DUREE_ABONNEMENT_JOURS;
    const dateExpiration = calculerDateExpirationAbonnement(
      dateDebut,
      dureeJours,
    );
    const pourcentageRestant = calculerPourcentageRestantAbonnement(
      dateDebut,
      dateExpiration,
      dateDebut,
    );

    if (options?.manager) {
      const repo = options.manager.getRepository(Abonnement);
      const existant = await repo.findOne({
        where: { utilisateur_id: utilisateurId },
      });
      if (existant) {
        throw new ConflictException(
          `Un abonnement existe déjà pour l'utilisateur "${utilisateurId}".`,
        );
      }

      const abonnement = repo.create({
        utilisateur_id: utilisateurId,
        statut: StatutAbonnement.ACTIF,
        date_debut: dateDebut,
        date_expiration: dateExpiration,
        pourcentage_restant: pourcentageRestant,
      });

      return repo.save(abonnement);
    }

    return this.createForUtilisateur({
      utilisateurId,
      dateDebut,
      dureeJours,
      statut: StatutAbonnement.ACTIF,
    });
  }

  async findById(id: string, includeUtilisateur = false): Promise<Abonnement> {
    const abonnement = await this.abonnementsRepository.findById(
      id,
      includeUtilisateur,
    );
    if (!abonnement) {
      throw new NotFoundException(`Abonnement "${id}" introuvable.`);
    }
    return abonnement;
  }

  async findByUtilisateurId(
    utilisateurId: string,
    includeUtilisateur = false,
  ): Promise<Abonnement | null> {
    return this.abonnementsRepository.findByUtilisateurId(
      utilisateurId,
      includeUtilisateur,
    );
  }

  async findActifByUtilisateurId(utilisateurId: string): Promise<Abonnement | null> {
    const abonnement = await this.abonnementsRepository.findActifByUtilisateurId(
      utilisateurId,
    );
    if (!abonnement || !abonnement.estActifEtValide()) {
      return null;
    }
    return abonnement;
  }

  async findAll(statut?: StatutAbonnement): Promise<Abonnement[]> {
    return this.abonnementsRepository.findAll(statut);
  }

  async createForUtilisateur(options: CreateAbonnementOptions): Promise<Abonnement> {
    const existant = await this.abonnementsRepository.findByUtilisateurId(
      options.utilisateurId,
    );
    if (existant) {
      throw new ConflictException(
        `Un abonnement existe déjà pour l'utilisateur "${options.utilisateurId}".`,
      );
    }

    return this.abonnementsRepository.createForUtilisateur(options);
  }

  async updateStatut(
    id: string,
    statut: StatutAbonnement,
    referenceDate: Date = new Date(),
  ): Promise<Abonnement> {
    const misAJour = await this.abonnementsRepository.updateStatut(
      id,
      statut,
      referenceDate,
    );
    if (!misAJour) {
      throw new NotFoundException(`Abonnement "${id}" introuvable.`);
    }
    return misAJour;
  }

  async findExpiringBefore(
    dateLimite: Date,
    statut: StatutAbonnement = StatutAbonnement.ACTIF,
  ): Promise<Abonnement[]> {
    return this.abonnementsRepository.findExpiringBefore(dateLimite, statut);
  }

  async save(abonnement: Abonnement): Promise<Abonnement> {
    return this.abonnementsRepository.save(abonnement);
  }

  calculerDateExpiration(
    dateDebut: Date,
    dureeJours: number = DUREE_ABONNEMENT_JOURS,
  ): Date {
    return calculerDateExpirationAbonnement(dateDebut, dureeJours);
  }

  calculerPourcentageRestant(
    dateDebut: Date,
    dateExpiration: Date,
    referenceDate: Date = new Date(),
  ): number {
    return calculerPourcentageRestantAbonnement(
      dateDebut,
      dateExpiration,
      referenceDate,
    );
  }
}
