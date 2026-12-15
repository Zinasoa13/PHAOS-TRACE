import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, IsNull, Repository } from 'typeorm';
import { RoleName } from '../../common/enums';
import { Projet } from '../projets/entities/projet.entity';
import { Abonnement } from '../abonnements/entities/abonnement.entity';
import { StatutAbonnement } from '../abonnements/enums/statut-abonnement.enum';
import type { NiveauNotification } from './entities/notification.entity';
import { NotificationsService } from './notifications.service';

const JOUR_MS = 24 * 60 * 60 * 1000;

/** Paliers de rappel avant échéance, du plus proche au plus lointain. */
const PALIERS = [
  { jours: 1, cle: 'J-1', niveau: 'critique' as NiveauNotification },
  { jours: 3, cle: 'J-3', niveau: 'importante' as NiveauNotification },
  { jours: 7, cle: 'J-7', niveau: 'importante' as NiveauNotification },
];

const palierPour = (joursRestants: number) => PALIERS.find((p) => joursRestants <= p.jours);

const formaterDuree = (jours: number) =>
  jours <= 0 ? "aujourd'hui" : jours === 1 ? 'demain' : `dans ${jours} jours`;

const formaterDate = (date: Date) =>
  date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });

/**
 * Vérifie toutes les heures les échéances (fenêtres de distribution, fins
 * d'abonnement). La clé de déduplication garantit un seul envoi par palier.
 */
@Injectable()
export class NotificationsScheduler {
  private readonly logger = new Logger(NotificationsScheduler.name);
  private enCours = false;

  constructor(
    private readonly notifications: NotificationsService,
    @InjectRepository(Projet)
    private readonly projetsRepository: Repository<Projet>,
    @InjectRepository(Abonnement)
    private readonly abonnementsRepository: Repository<Abonnement>,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async verifierEcheances(maintenant: Date = new Date()): Promise<void> {
    if (this.enCours) return;
    this.enCours = true;
    try {
      await this.verifierProjets(maintenant);
      await this.verifierAbonnements(maintenant);
    } catch (erreur) {
      this.logger.error(
        `Vérification des échéances impossible : ${erreur instanceof Error ? erreur.message : String(erreur)}`,
      );
    } finally {
      this.enCours = false;
    }
  }

  private async verifierProjets(maintenant: Date): Promise<void> {
    const projets = await this.projetsRepository.find({ where: { distribution_id: IsNull() } });

    for (const projet of projets) {
      const finBrute = projet.date_fin_distribution ?? projet.date_distribution_prevue;
      if (!finBrute) continue;
      const fin = new Date(finBrute);
      const joursRestants = Math.ceil((fin.getTime() - maintenant.getTime()) / JOUR_MS);
      const institutions = [projet.ministere_id, projet.bailleur_id];
      const liens = { [RoleName.SUPERADMIN]: '/admin/projets', defaut: '/institution/projets' };

      if (fin.getTime() < maintenant.getTime()) {
        const joursRetard = Math.max(1, Math.floor((maintenant.getTime() - fin.getTime()) / JOUR_MS));
        await this.notifications.emettre(
          { organisationIds: institutions, roles: [RoleName.SUPERADMIN] },
          {
            type: 'RETARD_PROJET_DISTRIBUTION',
            niveau: 'critique',
            titre: 'Distribution en retard',
            message: `Le projet « ${projet.titre} » a dépassé sa fin de distribution (${formaterDate(fin)}) depuis ${joursRetard} jour${joursRetard > 1 ? 's' : ''}, sans distribution enregistrée.`,
            liens,
            metadata: { projet_id: projet.id },
            cleDedup: `projet:${projet.id}:retard:${fin.toISOString().slice(0, 10)}`,
          },
        );
        continue;
      }

      const palier = palierPour(joursRestants);
      if (!palier) continue;
      await this.notifications.emettre(
        {
          organisationIds: institutions,
          roles: palier.jours === 1 ? [RoleName.SUPERADMIN] : [],
        },
        {
          type: 'APPROCHE_ECHEANCE_PROJET_DISTRIBUTION',
          niveau: palier.niveau,
          titre: `Échéance de distribution ${palier.cle}`,
          message: `La fenêtre de distribution du projet « ${projet.titre} » se termine ${formaterDuree(joursRestants)} (${formaterDate(fin)}).`,
          liens,
          metadata: { projet_id: projet.id, palier: palier.cle },
          cleDedup: `projet:${projet.id}:${palier.cle}:${fin.toISOString().slice(0, 10)}`,
        },
      );
    }
  }

  private async verifierAbonnements(maintenant: Date): Promise<void> {
    const limite = new Date(maintenant.getTime() + 7 * JOUR_MS);
    const abonnements = await this.abonnementsRepository.find({
      where: {
        statut: StatutAbonnement.ACTIF,
        date_expiration: Between(maintenant, limite),
      },
    });

    for (const abonnement of abonnements) {
      const expiration = new Date(abonnement.date_expiration);
      const joursRestants = Math.ceil((expiration.getTime() - maintenant.getTime()) / JOUR_MS);
      const palier = palierPour(joursRestants);
      if (!palier) continue;
      const echeance = expiration.toISOString().slice(0, 10);

      await this.notifications.emettre(
        { utilisateurIds: [abonnement.utilisateur_id] },
        {
          type: 'ABONNEMENT_EXPIRATION_PROCHE',
          niveau: palier.niveau,
          titre: `Abonnement : expiration ${formaterDuree(joursRestants)}`,
          message: `Votre abonnement expire le ${formaterDate(expiration)}. Pensez à le renouveler pour garder l'accès à votre espace.`,
          liens: {
            [RoleName.RESPONSABLE_ENTREPRISE]: '/company/abonnement',
            [RoleName.MINISTERE]: '/institution/abonnement',
          },
          metadata: { abonnement_id: abonnement.id, palier: palier.cle },
          cleDedup: `abonnement:${abonnement.id}:${palier.cle}:${echeance}`,
        },
      );

      if (palier.jours === 3) {
        await this.notifications.emettre(
          { roles: [RoleName.SUPERADMIN] },
          {
            type: 'ABONNEMENT_CLIENT_EXPIRATION_PROCHE',
            niveau: 'info',
            titre: 'Abonnement client bientôt expiré',
            message: `Un abonnement client expire le ${formaterDate(expiration)}. Une relance de renouvellement est conseillée.`,
            liens: { defaut: '/admin/abonnements' },
            metadata: { abonnement_id: abonnement.id, utilisateur_id: abonnement.utilisateur_id },
            cleDedup: `abonnement:${abonnement.id}:J-3:${echeance}`,
          },
        );
      }
    }
  }
}
