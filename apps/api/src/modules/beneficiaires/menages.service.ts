import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository, SelectQueryBuilder } from 'typeorm';
import { FilterMenagesDto } from './dto/filter-menages.dto';
import {
  Beneficiaire,
  StatutValidationMenage,
  StatutVenteMenage,
  TypeOperationMenage,
} from './entities/beneficiaire.entity';

export interface MenagesFiltrageReponse {
  items: Beneficiaire[];
  total: number;
  page: number;
  limit: number;
  compteurs: {
    total: number;
    validee: number;
    non_validee: number;
    vente: number;
    distribution: number;
  };
}

@Injectable()
export class MenagesService {
  constructor(
    @InjectRepository(Beneficiaire)
    private readonly menageRepository: Repository<Beneficiaire>,
  ) {}

  async lister(filtres: FilterMenagesDto = {}): Promise<MenagesFiltrageReponse> {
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

    const [items, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const compteursBruts = await this.calculerCompteurs(filtres);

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

    if (filtres.type_operation === TypeOperationMenage.DISTRIBUTION) {
      qb.andWhere(
        new Brackets((sub) => {
          sub
            .where('m.type_operation = :typeOpDist', {
              typeOpDist: TypeOperationMenage.DISTRIBUTION,
            })
            .orWhere('(m.type_operation IS NULL AND m.distribution_id IS NOT NULL)');
        }),
      );
    } else if (filtres.type_operation === TypeOperationMenage.VENTE) {
      qb.andWhere(
        new Brackets((sub) => {
          sub
            .where('m.type_operation = :typeOpVente', {
              typeOpVente: TypeOperationMenage.VENTE,
            })
            .orWhere(
              '(m.type_operation IS NULL AND m.distribution_id IS NULL AND m.statut_vente = :statutVenteValidee)',
              { statutVenteValidee: StatutVenteMenage.VALIDEE },
            );
        }),
      );
    }

    if (filtres.statut === StatutValidationMenage.VALIDEE) {
      qb.andWhere(
        new Brackets((sub) => {
          sub
            .where('m.statut_validation = :statutValidee', {
              statutValidee: StatutValidationMenage.VALIDEE,
            })
            .orWhere('m.achat_validee = true')
            .orWhere('m.statut_vente = :statutVenteVal', {
              statutVenteVal: StatutVenteMenage.VALIDEE,
            });
        }),
      );
    } else if (filtres.statut === StatutValidationMenage.NON_VALIDEE) {
      qb.andWhere(
        new Brackets((sub) => {
          sub
            .where('m.statut_validation = :statutNonValidee', {
              statutNonValidee: StatutValidationMenage.NON_VALIDEE,
            })
            .andWhere('m.achat_validee = false')
            .andWhere('m.statut_vente != :statutVenteVal', {
              statutVenteVal: StatutVenteMenage.VALIDEE,
            });
        }),
      );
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

  private async calculerCompteurs(filtres: FilterMenagesDto) {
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

    const row = await baseQb
      .select('COUNT(*)', 'total')
      .addSelect(
        `COUNT(*) FILTER (WHERE m.statut_validation = 'VALIDEE' OR m.achat_validee = true OR m.statut_vente = 'VALIDEE')`,
        'validee',
      )
      .addSelect(
        `COUNT(*) FILTER (WHERE m.type_operation = 'VENTE' OR (m.type_operation IS NULL AND m.distribution_id IS NULL AND m.statut_vente = 'VALIDEE'))`,
        'vente',
      )
      .addSelect(
        `COUNT(*) FILTER (WHERE m.type_operation = 'DISTRIBUTION' OR (m.type_operation IS NULL AND m.distribution_id IS NOT NULL))`,
        'distribution',
      )
      .getRawOne<{
        total?: string;
        validee?: string;
        vente?: string;
        distribution?: string;
      }>();

    const total = Number(row?.total ?? 0);
    const validee = Number(row?.validee ?? 0);
    return {
      total,
      validee,
      non_validee: Math.max(0, total - validee),
      vente: Number(row?.vente ?? 0),
      distribution: Number(row?.distribution ?? 0),
    };
  }
}
