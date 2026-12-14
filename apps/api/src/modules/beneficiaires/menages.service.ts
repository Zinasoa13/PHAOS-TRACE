import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository, SelectQueryBuilder } from 'typeorm';
import { normaliserSymboleSexe } from '../../common/utils/normaliser-sexe';
import { FilterMenagesDto } from './dto/filter-menages.dto';
import {
  CanalMenage,
  Beneficiaire,
  StatutVenteMenage,
} from './entities/beneficiaire.entity';
import { RoleName } from '../../common/enums';
import { User } from '../identity/users/entities/user.entity';
import { TypeVente } from '../ventes/entities/vente.entity';

export interface MenagesFiltrageReponse {
  items: Beneficiaire[];
  total: number;
  page: number;
  limit: number;
  compteurs: {
    total: number;
    vente: number;
    distribution: number;
    non_defini: number;
  };
}

@Injectable()
export class MenagesService {
  constructor(
    @InjectRepository(Beneficiaire)
    private readonly menageRepository: Repository<Beneficiaire>,
  ) {}

  async lister(
    user: User,
    filtres: FilterMenagesDto = {},
  ): Promise<MenagesFiltrageReponse> {
    const page = filtres.page ?? 1;
    const limit = filtres.limit ?? 500;

    const qb = this.menageRepository
      .createQueryBuilder('m')
      .leftJoinAndSelect('m.distribution', 'distribution')
      .leftJoinAndSelect('m.projet', 'projet')
      .leftJoinAndSelect('projet.ministere', 'ministere')
      .leftJoinAndSelect('projet.bailleur', 'bailleur')
      .orderBy('m.date_creation', 'DESC');

    this.appliquerFiltres(qb, filtres);
    this.appliquerDisponibilite(qb, filtres);
    this.appliquerPerimetreEntreprise(qb, user);

    const [items, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    for (const item of items) {
      const sexeNormalise = normaliserSymboleSexe(item.sexe ?? item.lahy_vavy);
      if (sexeNormalise) {
        item.sexe = sexeNormalise;
        item.lahy_vavy = sexeNormalise;
      }
    }

    const compteursBruts = await this.calculerCompteurs(filtres, user);

    return {
      items,
      total,
      page,
      limit,
      compteurs: compteursBruts,
    };
  }

  private appliquerFiltres(
    qb: SelectQueryBuilder<Beneficiaire>,
    filtres: FilterMenagesDto,
  ): void {
    if (filtres.lot?.trim()) {
      qb.andWhere('m.lot_import_id = :lot', { lot: filtres.lot.trim() });
    }

    if (filtres.region?.trim()) {
      const region = filtres.region.trim();
      qb.andWhere(
        new Brackets((sub) => {
          sub
            .where('LOWER(TRIM(COALESCE(m.faritra, \'\'))) = LOWER(TRIM(:region))', {
              region,
            })
            .orWhere('LOWER(TRIM(COALESCE(m.region, \'\'))) = LOWER(TRIM(:region))', {
              region,
            });
        }),
      );
    }

    if (filtres.canal) {
      qb.andWhere('m.canal = :canal', { canal: filtres.canal });
    }

    if (filtres.search?.trim()) {
      const q = `%${filtres.search.trim()}%`;
      qb.andWhere(
        new Brackets((sub) => {
          sub
            .where('m.nom_chef_menage ILIKE :q', { q })
            .orWhere('m.anarana_sy_fanampiny_loham_pianakaviana ILIKE :q', { q })
            .orWhere('m.numero_serie ILIKE :q', { q })
            .orWhere('m.cin ILIKE :q', { q })
            .orWhere('m.laharan_ny_karapanondro ILIKE :q', { q })
            .orWhere('m.telephone ILIKE :q', { q })
            .orWhere('m.laharana_telefaonina ILIKE :q', { q })
            .orWhere('m.commune ILIKE :q', { q })
            .orWhere('m.kaominina ILIKE :q', { q })
            .orWhere('m.fokontany ILIKE :q', { q })
            .orWhere('m.village ILIKE :q', { q })
            .orWhere('m.region ILIKE :q', { q })
            .orWhere('m.faritra ILIKE :q', { q });
        }),
      );
    }
  }

  private appliquerDisponibilite(
    qb: SelectQueryBuilder<Beneficiaire>,
    filtres: FilterMenagesDto,
  ): void {
    if (!filtres.disponibleUniquement) return;

    qb.andWhere('m.canal = :canalDisponible', {
      canalDisponible: CanalMenage.NON_DEFINI,
    })
      .andWhere('m.distribution_id IS NULL')
      .andWhere('m.statut_vente = :statutVenteDisponible', {
        statutVenteDisponible: StatutVenteMenage.NON_VALIDEE,
      });
  }

  private appliquerPerimetreEntreprise(
    qb: SelectQueryBuilder<Beneficiaire>,
    user: User,
  ): void {
    const role =
      typeof user.role === 'string' ? user.role : user.role?.name ?? '';
    if (role.toUpperCase() !== RoleName.RESPONSABLE_ENTREPRISE) return;
    if (!user.organizationId) {
      throw new ForbiddenException(
        'Aucune entreprise n’est associée à ce compte.',
      );
    }

    // Ménages servis par l'entreprise : vente finale par un de ses agents
    // terrain, ou vente / distribution d'un de ses produits (produit de
    // l'entreprise par son lot OU par un entrepôt rattaché).
    const produitDeLEntreprise = (alias: string) =>
      `(EXISTS (SELECT 1 FROM "lots_produit" lp_${alias} WHERE lp_${alias}.id = ${alias}."lot_produit_id" AND lp_${alias}."id_entreprise_ref" = :organizationId) OR EXISTS (SELECT 1 FROM "entrepots_organizations" eo_${alias} WHERE eo_${alias}."entrepot_id" = ${alias}."entrepot_id" AND eo_${alias}."organization_id" = :organizationId))`;
    qb.andWhere(
      '(' +
        // Vente finale (ménage) par un agent terrain de l'entreprise.
        'EXISTS (SELECT 1 FROM "ventes" vente_entreprise INNER JOIN "users" agent_entreprise ON agent_entreprise.id = vente_entreprise."vendeur_agent_id" WHERE vente_entreprise."menage_id" = m.id AND vente_entreprise."type_vente" = :typeVenteEntreprise AND agent_entreprise."organizationId" = :organizationId)' +
        // Vente finale (ménage) d'un produit de l'entreprise.
        ` OR EXISTS (SELECT 1 FROM "ventes" vente_prod INNER JOIN "vente_produits" vp_ent ON vp_ent."vente_id" = vente_prod.id INNER JOIN "produits" prod_ent ON prod_ent.id = vp_ent."produit_id" WHERE vente_prod."menage_id" = m.id AND vente_prod."type_vente" = :typeVenteEntreprise AND ${produitDeLEntreprise('prod_ent')})` +
        // Distribution d'un produit de l'entreprise à ce ménage.
        ` OR EXISTS (SELECT 1 FROM "distributions" dist_ent INNER JOIN "produits" prod_dist ON prod_dist.id = dist_ent."produit_id" WHERE (dist_ent."menage_id" = m.id OR dist_ent.id = m."distribution_id") AND ${produitDeLEntreprise('prod_dist')})` +
        ')',
      {
        typeVenteEntreprise: TypeVente.VENTE_MENAGE_AGENT,
        organizationId: user.organizationId,
      },
    );
  }

  private async calculerCompteurs(
    filtres: FilterMenagesDto,
    user: User,
  ) {
    const baseQb = this.menageRepository.createQueryBuilder('m');
    if (filtres.lot?.trim()) {
      baseQb.andWhere('m.lot_import_id = :lot', { lot: filtres.lot.trim() });
    }
    if (filtres.region?.trim()) {
      const region = filtres.region.trim();
      baseQb.andWhere(
        new Brackets((sub) => {
          sub
            .where('LOWER(TRIM(COALESCE(m.faritra, \'\'))) = LOWER(TRIM(:region))', {
              region,
            })
            .orWhere('LOWER(TRIM(COALESCE(m.region, \'\'))) = LOWER(TRIM(:region))', {
              region,
            });
        }),
      );
    }
    this.appliquerDisponibilite(baseQb, filtres);
    this.appliquerPerimetreEntreprise(baseQb, user);

    const row = await baseQb
      .select('COUNT(*)', 'total')
      .addSelect(`COUNT(*) FILTER (WHERE m.canal = 'vente')`, 'vente')
      .addSelect(`COUNT(*) FILTER (WHERE m.canal = 'distribution')`, 'distribution')
      .addSelect(`COUNT(*) FILTER (WHERE m.canal = 'non-définis')`, 'non_defini')
      .getRawOne<{
        total?: string;
        vente?: string;
        distribution?: string;
        non_defini?: string;
      }>();

    const total = Number(row?.total ?? 0);
    return {
      total,
      vente: Number(row?.vente ?? 0),
      distribution: Number(row?.distribution ?? 0),
      non_defini: Number(row?.non_defini ?? 0),
    };
  }
}
