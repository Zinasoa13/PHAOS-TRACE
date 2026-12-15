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
import {
  SQL_JOURNAL_MOUVEMENTS,
  conditionPerimetreJournal,
} from '../historique/historique.sql';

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

  /**
   * Périmètre des ménages selon le compte, dérivé de l'historique des
   * mouvements (anciens comme récents) :
   *  - entreprise : ménage concerné par un mouvement d'un produit de ses lots
   *    (vente, distribution, suivi SAV, garantie…) ou détenteur d'un tel produit ;
   *  - ministère / bailleur : ménage d'un de ses projets, ou concerné par un
   *    mouvement rattaché à un de ses projets.
   */
  private appliquerPerimetreEntreprise(
    qb: SelectQueryBuilder<Beneficiaire>,
    user: User,
  ): void {
    const role = (
      typeof user.role === 'string' ? user.role : user.role?.name ?? ''
    ).toUpperCase();
    const estEntreprise = role === RoleName.RESPONSABLE_ENTREPRISE;
    const estInstitution = role === RoleName.MINISTERE;
    if (!estEntreprise && !estInstitution) return;
    if (!user.organizationId) {
      throw new ForbiddenException(
        'Aucune organisation n’est associée à ce compte.',
      );
    }

    const menagesDuJournal = `m.id IN (SELECT j.menage_id FROM (${SQL_JOURNAL_MOUVEMENTS}) j WHERE j.menage_id IS NOT NULL AND ${conditionPerimetreJournal(
      estEntreprise ? 'ENTREPRISE' : 'INSTITUTION',
      ':organizationId',
    )})`;

    const rattachementDirect = estEntreprise
      ? 'EXISTS (SELECT 1 FROM "produits" prod_m INNER JOIN "lots_produit" lp_m ON lp_m.id = prod_m."lot_produit_id" WHERE prod_m.id = m."produit_id" AND lp_m."id_entreprise_ref" = :organizationId)'
      : 'EXISTS (SELECT 1 FROM "projets" pj_m WHERE pj_m.id = m."projet_id" AND (pj_m."ministere_id" = :organizationId OR pj_m."bailleur_id" = :organizationId))';

    qb.andWhere(`(${menagesDuJournal} OR ${rattachementDirect})`, {
      organizationId: user.organizationId,
    });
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
