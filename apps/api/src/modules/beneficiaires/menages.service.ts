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

/** Suivi d'usage SAV d'un ménage, tel qu'affiché à l'entreprise / au ministère. */
export interface SuiviUsageMenage {
  id: string;
  date_suivi: Date;
  categorie_suivi: 'utilisation' | 'incident';
  detail_utilisation: string | null;
  detail_incident: string | null;
  satisfaction_etoiles: number;
  sensibilisation_realisee: boolean;
  numero_serie: string | null;
  agent_nom: string | null;
}

type PerimetreSuivi = {
  type: 'ENTREPRISE' | 'INSTITUTION';
  organisationId: string;
};

export interface CompteursSuiviMenages {
  menages_suivis: number;
  jamais_suivis: number;
  incidents: number;
  satisfaction_moyenne: number | null;
}

export interface MenagesFiltrageReponse {
  items: Array<Beneficiaire & { suivis?: SuiviUsageMenage[] }>;
  /** Entreprise / ministère : indicateurs de suivi d'usage sur tout le périmètre filtré. */
  compteurs_suivi?: CompteursSuiviMenages;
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

    // Entreprise / ministère : suivis d'usage SAV de ces ménages.
    const perimetreSuivi = this.perimetreSuivi(user);
    let compteursSuivi: CompteursSuiviMenages | undefined;
    if (perimetreSuivi) {
      await this.attacherSuivis(items, perimetreSuivi);
      compteursSuivi = await this.calculerCompteursSuivi(
        filtres,
        user,
        perimetreSuivi,
      );
    }

    return {
      items,
      ...(compteursSuivi ? { compteurs_suivi: compteursSuivi } : {}),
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

  /**
   * Périmètre des suivis affichés avec les ménages :
   *  - entreprise : suivis des foyers de ses lots ;
   *  - ministère : tous les suivis des ménages de son périmètre (ménages de
   *    ses projets ou concernés par leurs mouvements, déjà filtrés).
   */
  private perimetreSuivi(user: User): PerimetreSuivi | null {
    const role = (
      typeof user.role === 'string' ? user.role : user.role?.name ?? ''
    ).toUpperCase();
    if (!user.organizationId) return null;
    if (role === RoleName.RESPONSABLE_ENTREPRISE) {
      return { type: 'ENTREPRISE', organisationId: user.organizationId };
    }
    if (role === RoleName.MINISTERE) {
      return { type: 'INSTITUTION', organisationId: user.organizationId };
    }
    return null;
  }

  /**
   * Source des suivis ($1 = organisation). Pour une entreprise, seuls les
   * foyers de ses lots ; pour un ministère, $1 n'est pas filtrant (ménages
   * déjà limités à son périmètre) mais reste référencé pour garder la même
   * numérotation des paramètres.
   */
  private static sqlSuivis(perimetre: PerimetreSuivi): string {
    const lot =
      perimetre.type === 'ENTREPRISE'
        ? 'JOIN lots_produit lp ON lp.id = p.lot_produit_id AND lp.id_entreprise_ref = $1'
        : 'CROSS JOIN (SELECT $1::uuid AS organisation) org';
    return `
    FROM suivi_usage_sav s
    JOIN produits p ON p.id = s.produit_id
    ${lot}
    LEFT JOIN users a ON a.id = s.agent_id`;
  }

  private async attacherSuivis(
    items: Array<Beneficiaire & { suivis?: SuiviUsageMenage[] }>,
    perimetre: PerimetreSuivi,
  ): Promise<void> {
    for (const item of items) item.suivis = [];
    if (items.length === 0) return;
    const lignes: Array<SuiviUsageMenage & { menage_id: string }> =
      await this.menageRepository.query(
        `SELECT s.id, s.menage_id, s.date_suivi,
                s.categorie_suivi::text AS categorie_suivi,
                s.detail_utilisation::text AS detail_utilisation,
                s.detail_incident::text AS detail_incident,
                s.satisfaction_etoiles, s.sensibilisation_realisee,
                p.numero_serie,
                NULLIF(TRIM(CONCAT_WS(' ', a."firstName", a."lastName")), '') AS agent_nom
           ${MenagesService.sqlSuivis(perimetre)}
          WHERE s.menage_id = ANY($2::uuid[])
          ORDER BY s.date_suivi DESC`,
        [perimetre.organisationId, items.map((item) => item.id)],
      );
    const parMenage = new Map(items.map((item) => [item.id, item]));
    for (const { menage_id, ...suivi } of lignes) {
      parMenage.get(menage_id)?.suivis?.push({
        ...suivi,
        satisfaction_etoiles: Number(suivi.satisfaction_etoiles),
      });
    }
  }

  private async calculerCompteursSuivi(
    filtres: FilterMenagesDto,
    user: User,
    perimetre: PerimetreSuivi,
  ): Promise<CompteursSuiviMenages> {
    // Mêmes ménages que la liste (filtres + périmètre), sans pagination.
    const idsQb = this.menageRepository.createQueryBuilder('m').select('m.id');
    this.appliquerFiltres(idsQb, filtres);
    this.appliquerDisponibilite(idsQb, filtres);
    this.appliquerPerimetreEntreprise(idsQb, user);
    const [sousRequete, parametres] = idsQb.getQueryAndParameters();
    // Décale les paramètres de la sous-requête après $1 (organisation).
    const sousRequeteDecalee = sousRequete.replace(
      /\$(\d+)/g,
      (_: string, n: string) => `$${Number(n) + 1}`,
    );
    const lignes: Array<{
      total?: string;
      suivis?: string;
      incidents?: string;
      satisfaction?: string | null;
    }> = await this.menageRepository.query(
      `WITH perimetre AS (${sousRequeteDecalee}),
            suivis AS (
              SELECT s.menage_id, s.categorie_suivi::text AS categorie, s.satisfaction_etoiles
                ${MenagesService.sqlSuivis(perimetre)}
               WHERE s.menage_id IN (SELECT * FROM perimetre)
            )
       SELECT (SELECT COUNT(*) FROM perimetre) AS total,
              (SELECT COUNT(DISTINCT menage_id) FROM suivis) AS suivis,
              (SELECT COUNT(*) FROM suivis WHERE categorie = 'incident') AS incidents,
              (SELECT AVG(satisfaction_etoiles) FROM suivis) AS satisfaction`,
      [perimetre.organisationId, ...parametres],
    );
    const ligne = lignes[0] ?? {};
    const total = Number(ligne.total ?? 0);
    const suivis = Number(ligne.suivis ?? 0);
    return {
      menages_suivis: suivis,
      jamais_suivis: Math.max(0, total - suivis),
      incidents: Number(ligne.incidents ?? 0),
      satisfaction_moyenne:
        ligne.satisfaction === null || ligne.satisfaction === undefined
          ? null
          : Math.round(Number(ligne.satisfaction) * 10) / 10,
    };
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
