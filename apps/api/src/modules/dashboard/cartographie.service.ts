import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ObjectLiteral, Repository, SelectQueryBuilder } from 'typeorm';
import { RoleName } from '../../common/enums';
import { Beneficiaire } from '../beneficiaires/entities/beneficiaire.entity';
import { User } from '../identity/users/entities/user.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { Projet } from '../projets/entities/projet.entity';
import { TypeVente, Vente } from '../ventes/entities/vente.entity';

@Injectable()
export class CartographieService {
  constructor(
    @InjectRepository(Vente)
    private readonly venteRepository: Repository<Vente>,
    @InjectRepository(Beneficiaire)
    private readonly beneficiaireRepository: Repository<Beneficiaire>,
    @InjectRepository(Projet)
    private readonly projetRepository: Repository<Projet>,
    @InjectRepository(Organization)
    private readonly organizationRepository: Repository<Organization>,
  ) {}

  async obtenirEntreprise(user: User, region?: string) {
    const role = this.roleDe(user);
    if (role !== RoleName.SUPERADMIN && !user.organizationId) {
      throw new ForbiddenException(
        'Aucune entreprise n’est associée à ce compte.',
      );
    }
    const qb = this.venteRepository
      .createQueryBuilder('vente')
      .leftJoinAndSelect('vente.menage', 'menage')
      .where('vente.latitude IS NOT NULL')
      .andWhere('vente.longitude IS NOT NULL');

    if (role !== RoleName.SUPERADMIN) {
      qb.andWhere(
        '(EXISTS (SELECT 1 FROM users vendeur_direct WHERE vendeur_direct.id = vente.vendeur_agent_id AND vendeur_direct."organizationId" = :organizationId) OR (vente.type_vente = :typeVenteRevendeurClient AND EXISTS (SELECT 1 FROM ventes vente_initiale INNER JOIN users agent_initial ON agent_initial.id = vente_initiale.vendeur_agent_id WHERE vente_initiale.revendeur_cree_id = vente.vendeur_agent_id AND vente_initiale.type_vente = :typeVenteRevendeur AND agent_initial."organizationId" = :organizationId)))',
        {
          organizationId: user.organizationId,
          typeVenteRevendeurClient: TypeVente.VENTE_MENAGE_REVENDEUR,
          typeVenteRevendeur: TypeVente.VENTE_REVENDEUR,
        },
      );
    }
    this.appliquerFiltreRegion(
      qb,
      region,
      "COALESCE(NULLIF(TRIM(vente.region), ''), NULLIF(TRIM(menage.faritra), ''), NULLIF(TRIM(menage.region), ''))",
    );
    const ventes = await qb.orderBy('vente.date_vente', 'DESC').getMany();
    return {
      total_points: ventes.length,
      points: ventes.map((vente) => ({
        id: vente.id,
        type:
          vente.type_vente === TypeVente.VENTE_REVENDEUR
            ? 'revendeur'
            : 'vente',
        latitude: vente.latitude,
        longitude: vente.longitude,
        region:
          vente.region ?? vente.menage?.faritra ?? vente.menage?.region ?? null,
        nom: vente.nom_acheteur,
        telephone: vente.telephone_acheteur,
        adresse: vente.adresse_village_fokontany,
        date: vente.date_vente,
      })),
    };
  }

  async obtenirInstitutionnelle(user: User, region?: string, statut?: string) {
    const role = this.roleDe(user);
    if (role !== RoleName.SUPERADMIN && !user.organizationId) {
      throw new ForbiddenException(
        'Aucun ministère n’est associé à ce compte.',
      );
    }
    const organisation = user.organizationId
      ? await this.organizationRepository.findOne({
          where: { id: user.organizationId },
          select: { id: true, name: true },
        })
      : null;
    const projetsQuery = this.projetRepository.createQueryBuilder('projet');
    if (role !== RoleName.SUPERADMIN) {
      if (!organisation) {
        throw new ForbiddenException(
          'Le ministère associé à ce compte est introuvable.',
        );
      }
      projetsQuery.where(
        '(projet.ministere_id = :organizationId OR LOWER(TRIM(projet.nom_ministere)) = LOWER(TRIM(:organizationName)))',
        {
          organizationId: user.organizationId,
          organizationName: organisation.name,
        },
      );
    }
    const projets = await projetsQuery.getMany();
    const projetIds = projets.map((projet) => projet.id);
    if (projetIds.length === 0) {
      return { total_menages: 0, total_points: 0, points: [] };
    }

    const qb = this.beneficiaireRepository
      .createQueryBuilder('menage')
      .leftJoinAndSelect('menage.distribution', 'distribution')
      .where('menage.projet_id IN (:...projetIds)', { projetIds });
    this.appliquerFiltreRegion(
      qb,
      region,
      "COALESCE(NULLIF(TRIM(menage.region), ''), NULLIF(TRIM(menage.faritra), ''))",
    );

    if (
      statut === 'distribution_effectuee' ||
      statut === 'distribution-effectuee'
    ) {
      qb.andWhere('menage.distribution_id IS NOT NULL');
    } else if (
      statut === 'menage_enregistre' ||
      statut === 'enregistree' ||
      statut === 'enregistrée'
    ) {
      qb.andWhere('menage.distribution_id IS NULL');
    } else if (statut && statut !== 'tous' && statut !== 'tout') {
      throw new BadRequestException(
        'Le statut doit être distribution_effectuee, menage_enregistre ou tous.',
      );
    }

    const menages = await qb
      .orderBy('menage.date_mise_a_jour', 'DESC')
      .getMany();
    const points = menages
      .filter(
        (menage) =>
          menage.latitude !== null &&
          menage.latitude !== undefined &&
          menage.longitude !== null &&
          menage.longitude !== undefined,
      )
      .map((menage) => ({
        id: menage.id,
        statut: menage.distribution_id
          ? 'distribution_effectuee'
          : 'menage_enregistre',
        latitude: menage.latitude!,
        longitude: menage.longitude!,
        region: menage.region ?? menage.faritra ?? null,
        nom:
          menage.anarana_sy_fanampiny_loham_pianakaviana ??
          menage.nom_chef_menage,
        distribution_id: menage.distribution_id ?? null,
        date: menage.distribution?.date_distribution ?? menage.date_mise_a_jour,
      }));

    return {
      total_menages: menages.length,
      total_points: points.length,
      points,
    };
  }

  private appliquerFiltreRegion<T extends ObjectLiteral>(
    query: SelectQueryBuilder<T>,
    region: string | undefined,
    colonne: string,
  ) {
    if (region?.trim()) {
      query.andWhere(`LOWER(TRIM(${colonne})) = LOWER(TRIM(:region))`, {
        region: region.trim(),
      });
    }
  }

  private roleDe(user: User): string | undefined {
    return typeof user.role === 'string' ? user.role : user.role?.name;
  }
}
