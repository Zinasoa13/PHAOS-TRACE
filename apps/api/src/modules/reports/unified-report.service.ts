import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ObjectLiteral, Repository, SelectQueryBuilder } from 'typeorm';
import * as ExcelJS from 'exceljs';
import {
  Beneficiaire,
  StatutValidationMenage,
  StatutVenteMenage,
  TypeOperationMenage,
} from '../beneficiaires/entities/beneficiaire.entity';
import {
  Distribution,
  CanalDistribution,
} from '../distributions/entities/distribution.entity/distribution.entity';
import { User } from '../identity/users/entities/user.entity';
import { Projet } from '../projets/entities/projet.entity';
import { ProjetRegion } from '../projets/entities/projet-region.entity';
import {
  TypeRapport,
  UnifiedReportFilterDto,
} from './dto/unified-report-filter.dto';
import {
  TypeVente,
  StatutPaiementVente,
  Vente,
} from '../ventes/entities/vente.entity';
import { RoleName } from '../../common/enums';
import { Retour } from '../sav/entities/retour.entity';
import { Rebut } from '../sav/entities/rebut.entity';

type RapportRole =
  | RoleName.SUPERADMIN
  | RoleName.RESPONSABLE_ENTREPRISE
  | RoleName.MINISTERE;
type ExportFormat = 'csv' | 'xlsx' | 'pdf';

export interface UnifiedReportData {
  type_rapport: TypeRapport;
  filtres: Omit<UnifiedReportFilterDto, 'entreprise_id'> & {
    entreprise_id?: string;
  };
  kpis: Record<string, number>;
  linecharts: Record<string, Array<Record<string, string | number>>>;
  regions: Array<Record<string, string | number>>;
  cartographie: {
    operations: Array<Record<string, string | number | null>>;
    menages_valides: Array<Record<string, string | number | null>>;
    revendeurs: Array<Record<string, string | number | null>>;
  };
}

@Injectable()
export class UnifiedReportService {
  constructor(
    @InjectRepository(Vente)
    private readonly venteRepository: Repository<Vente>,
    @InjectRepository(Distribution)
    private readonly distributionRepository: Repository<Distribution>,
    @InjectRepository(ProjetRegion)
    private readonly projetRegionRepository: Repository<ProjetRegion>,
    @InjectRepository(Projet)
    private readonly projetRepository: Repository<Projet>,
  ) {}

  async obtenirRapport(
    filtres: UnifiedReportFilterDto,
    utilisateur: User,
  ): Promise<UnifiedReportData> {
    if (
      filtres.date_debut &&
      filtres.date_fin &&
      new Date(filtres.date_debut).getTime() >
        new Date(filtres.date_fin).getTime()
    ) {
      throw new BadRequestException(
        'date_debut doit être antérieure ou égale à date_fin.',
      );
    }
    const role = this.normaliserRole(utilisateur);
    this.verifierVueAutorisee(filtres.type_rapport, role);

    const organizationId = utilisateur.organizationId;
    if (role !== RoleName.SUPERADMIN && !organizationId) {
      throw new ForbiddenException(
        'Aucune organisation n’est rattachée à ce compte.',
      );
    }

    if (
      filtres.entreprise_id &&
      role !== RoleName.SUPERADMIN &&
      filtres.entreprise_id !== organizationId
    ) {
      throw new ForbiddenException(
        'Vous ne pouvez consulter que les données de votre organisation.',
      );
    }

    if (filtres.type_rapport === TypeRapport.ENTREPRISE) {
      const entrepriseId =
        role === RoleName.SUPERADMIN ? filtres.entreprise_id : organizationId;
      return this.rapportEntreprise(filtres, entrepriseId);
    }

    if (filtres.entreprise_id) {
      throw new BadRequestException(
        'Le filtre entreprise_id est réservé à la vue ENTREPRISE.',
      );
    }
    return this.rapportMinistere(
      filtres,
      role === RoleName.SUPERADMIN ? undefined : organizationId,
      role,
    );
  }

  async exporter(
    rapport: UnifiedReportData,
    format: ExportFormat,
  ): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    if (format === 'csv') {
      const lignes = this.lignesExport(rapport);
      const csv = lignes
        .map((ligne) =>
          ligne.map((cellule) => this.csvCellule(cellule)).join(';'),
        )
        .join('\r\n');
      return {
        buffer: Buffer.from(`\uFEFF${csv}`, 'utf8'),
        contentType: 'text/csv; charset=utf-8',
        filename: `rapport-${rapport.type_rapport.toLowerCase()}.csv`,
      };
    }

    if (format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      const kpis = workbook.addWorksheet('Indicateurs');
      kpis.addRows(
        this.lignesExport(rapport).slice(
          0,
          Object.keys(rapport.kpis).length + 1,
        ),
      );
      const series = workbook.addWorksheet('Séries');
      series.addRow(['Graphique', 'Période', 'Indicateur', 'Valeur']);
      for (const [graphique, points] of Object.entries(rapport.linecharts)) {
        for (const point of points) {
          for (const [indicateur, valeur] of Object.entries(point)) {
            if (indicateur !== 'date') {
              series.addRow([graphique, point.date, indicateur, valeur]);
            }
          }
        }
      }
      const regions = workbook.addWorksheet('Régions');
      const regionRows = rapport.regions;
      regions.addRow(
        regionRows.length ? Object.keys(regionRows[0]) : ['Région'],
      );
      for (const region of regionRows) regions.addRow(Object.values(region));
      const output = await workbook.xlsx.writeBuffer();
      return {
        buffer: Buffer.from(output),
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: `rapport-${rapport.type_rapport.toLowerCase()}.xlsx`,
      };
    }

    const pdf = await this.genererPdf(rapport);
    return {
      buffer: pdf,
      contentType: 'application/pdf',
      filename: `rapport-${rapport.type_rapport.toLowerCase()}.pdf`,
    };
  }

  private async rapportEntreprise(
    filtres: UnifiedReportFilterDto,
    entrepriseId?: string,
  ): Promise<UnifiedReportData> {
    const qb = this.venteRepository
      .createQueryBuilder('vente')
      .leftJoinAndSelect('vente.vendeurAgent', 'vendeurAgent')
      .leftJoinAndSelect('vente.revendeurCree', 'revendeurCree')
      .leftJoinAndSelect('vente.menage', 'menage')
      .leftJoinAndSelect('vente.produits', 'venteProduit');

    this.appliquerDates(qb, 'vente.date_vente', filtres);
    if (filtres.region?.trim()) {
      if (this.normaliser(filtres.region) === 'non renseignée') {
        qb.andWhere(
          "NULLIF(TRIM(COALESCE(vente.region, menage.faritra, menage.region)), '') IS NULL",
        );
      } else {
        qb.andWhere(
          "COALESCE(NULLIF(TRIM(vente.region), ''), NULLIF(TRIM(menage.faritra), ''), NULLIF(TRIM(menage.region), '')) ILIKE :region",
          { region: `%${filtres.region.trim()}%` },
        );
      }
    }
    if (filtres.projet_id) {
      qb.andWhere('menage.projet_id = :projetId', {
        projetId: filtres.projet_id,
      });
    }
    if (entrepriseId) {
      qb.andWhere(
        '(vendeurAgent.organizationId = :entrepriseId OR (vente.type_vente = :venteRevendeurClient AND EXISTS (SELECT 1 FROM ventes vente_initiale JOIN users agent_initial ON agent_initial.id = vente_initiale.vendeur_agent_id WHERE vente_initiale.revendeur_cree_id = vente.vendeur_agent_id AND vente_initiale.type_vente = :venteRevendeur AND agent_initial."organizationId" = :entrepriseId)))',
        {
          entrepriseId,
          venteRevendeurClient: TypeVente.VENTE_MENAGE_REVENDEUR,
          venteRevendeur: TypeVente.VENTE_REVENDEUR,
        },
      );
    }

    const ventes = await qb.getMany();
    const distributionsQb = this.distributionRepository
      .createQueryBuilder('distribution')
      .leftJoin('distribution.produit', 'distributionProduit')
      .leftJoin('distributionProduit.lotProduit', 'distributionLot')
      .leftJoin('distribution.menage', 'distributionMenage');
    this.appliquerDates(
      distributionsQb,
      'distribution.date_distribution',
      filtres,
    );
    if (entrepriseId) {
      distributionsQb.andWhere(
        'distributionLot.id_entreprise_ref = :entrepriseId',
        { entrepriseId },
      );
    }
    if (filtres.region?.trim()) {
      distributionsQb.andWhere('distribution.region ILIKE :region', {
        region: `%${filtres.region.trim()}%`,
      });
    }
    if (filtres.projet_id) {
      distributionsQb.andWhere('distributionMenage.projet_id = :projetId', {
        projetId: filtres.projet_id,
      });
    }
    const distributions = await distributionsQb.getMany();
    const [savRetours, savRebuts] = await Promise.all([
      this.compterMouvementsSav(Retour, 'date_retour', filtres, entrepriseId),
      this.compterMouvementsSav(Rebut, 'date_rebut', filtres, entrepriseId),
    ]);
    const menagesVente = new Map<string, Beneficiaire>();
    const revendeurs = new Set<string>();
    const parRegion = new Map<
      string,
      { ventes: number; menages: Set<string> }
    >();
    const ventesParCanal = new Map<string, Record<string, string | number>>();
    const ecoulement = new Map<string, Record<string, string | number>>();
    let chiffreAffaires = 0;

    for (const vente of ventes) {
      const region = this.regionVente(vente);
      const periode = this.periode(vente.date_vente, filtres);
      const quantite = (vente.produits ?? []).reduce(
        (total, produit) => total + (Number(produit.quantite) || 0),
        0,
      );
      if (vente.statut_paiement === StatutPaiementVente.PAYE) {
        chiffreAffaires += Number(vente.montant_total) || 0;
      }
      if (vente.menage_id && vente.menage) {
        menagesVente.set(vente.menage_id, vente.menage);
      }
      if (
        vente.type_vente === TypeVente.VENTE_REVENDEUR &&
        vente.revendeur_cree_id
      ) {
        revendeurs.add(vente.revendeur_cree_id);
      }

      const regionStats = parRegion.get(region) ?? {
        ventes: 0,
        menages: new Set<string>(),
      };
      regionStats.ventes += 1;
      if (
        vente.menage_id &&
        vente.menage?.statut_vente === StatutVenteMenage.VALIDEE
      ) {
        regionStats.menages.add(vente.menage_id);
      }
      parRegion.set(region, regionStats);

      const canalPoint = ventesParCanal.get(periode) ?? {
        date: periode,
        vente_revendeur: 0,
        vente_menage_agent: 0,
        vente_client_final: 0,
      };
      if (vente.type_vente === TypeVente.VENTE_REVENDEUR) {
        canalPoint.vente_revendeur = Number(canalPoint.vente_revendeur) + 1;
      } else if (vente.type_vente === TypeVente.VENTE_MENAGE_AGENT) {
        canalPoint.vente_menage_agent =
          Number(canalPoint.vente_menage_agent) + 1;
      } else {
        canalPoint.vente_client_final =
          Number(canalPoint.vente_client_final) + 1;
      }
      ventesParCanal.set(periode, canalPoint);

      const sellThroughPoint = ecoulement.get(periode) ?? {
        date: periode,
        unites_cedees_revendeurs: 0,
        unites_vendues_clients: 0,
      };
      if (vente.type_vente === TypeVente.VENTE_REVENDEUR) {
        sellThroughPoint.unites_cedees_revendeurs =
          Number(sellThroughPoint.unites_cedees_revendeurs) + quantite;
      } else {
        sellThroughPoint.unites_vendues_clients =
          Number(sellThroughPoint.unites_vendues_clients) + quantite;
      }
      ecoulement.set(periode, sellThroughPoint);
    }

    const pointsVentes = Array.from(ventesParCanal.values()).sort(
      this.trierParDate,
    );
    const distributionsParDate = new Map<string, number>();
    for (const distribution of distributions) {
      const periode = this.periode(distribution.date_distribution, filtres);
      distributionsParDate.set(
        periode,
        (distributionsParDate.get(periode) ?? 0) + 1,
      );
    }
    const pointsDistributions = Array.from(distributionsParDate.entries())
      .map(([date, count]) => ({ date, distributions_effectuees: count }))
      .sort(this.trierParDate);
    const pointsEcoulement = Array.from(ecoulement.values()).sort(
      this.trierParDate,
    );
    const menagesValidesCarte = new Map<
      string,
      Record<string, string | number | null>
    >();
    const revendeursCarte = new Map<
      string,
      Record<string, string | number | null>
    >();
    for (const vente of ventes) {
      if (
        vente.menage_id &&
        vente.menage?.statut_vente === StatutVenteMenage.VALIDEE &&
        this.aCoordonnees(vente.latitude, vente.longitude)
      ) {
        menagesValidesCarte.set(vente.menage_id, {
          id: vente.menage_id,
          nom: vente.menage.nom_chef_menage ?? vente.nom_acheteur,
          latitude: vente.latitude,
          longitude: vente.longitude,
          region: this.regionVente(vente),
        });
      }
      if (
        vente.type_vente === TypeVente.VENTE_REVENDEUR &&
        vente.revendeur_cree_id &&
        this.aCoordonnees(vente.latitude, vente.longitude)
      ) {
        revendeursCarte.set(vente.revendeur_cree_id, {
          id: vente.revendeur_cree_id,
          nom: vente.revendeurCree
            ? `${vente.revendeurCree.firstName} ${vente.revendeurCree.lastName}`.trim()
            : vente.nom_acheteur,
          latitude: vente.latitude,
          longitude: vente.longitude,
          region: this.regionVente(vente),
        });
      }
    }
    return {
      type_rapport: TypeRapport.ENTREPRISE,
      filtres: { ...filtres, entreprise_id: entrepriseId },
      kpis: {
        ventes_effectuees: ventes.length,
        distributions_effectuees: distributions.length,
        chiffre_affaires_encaisse: Number(chiffreAffaires.toFixed(2)),
        menages_total_vente: menagesVente.size,
        menages_statut_vente_validee: Array.from(menagesVente.values()).filter(
          (menage) => menage.statut_vente === StatutVenteMenage.VALIDEE,
        ).length,
        revendeurs_enregistres: revendeurs.size,
        sav_retours: savRetours,
        sav_rebuts: savRebuts,
      },
      linecharts: {
        ventes_par_canal: pointsVentes,
        ecoulement_revendeurs: pointsEcoulement,
        distributions_effectuees: pointsDistributions,
      },
      regions: Array.from(parRegion.entries())
        .map(([region, stats]) => ({
          region,
          ventes_effectuees: stats.ventes,
          menages_statut_vente_validee: stats.menages.size,
        }))
        .sort(
          (a, b) => Number(b.ventes_effectuees) - Number(a.ventes_effectuees),
        ),
      cartographie: {
        operations: ventes
          .filter((vente) => this.aCoordonnees(vente.latitude, vente.longitude))
          .map((vente) => ({
            id: vente.id,
            latitude: vente.latitude,
            longitude: vente.longitude,
            region: this.regionVente(vente),
            type: vente.type_vente,
          })),
        menages_valides: Array.from(menagesValidesCarte.values()),
        revendeurs: Array.from(revendeursCarte.values()),
      },
    };
  }

  private async rapportMinistere(
    filtres: UnifiedReportFilterDto,
    organizationId: string | undefined,
    role: RapportRole,
  ): Promise<UnifiedReportData> {
    const projetsQb = this.projetRepository.createQueryBuilder('projet');
    if (filtres.projet_id) {
      projetsQb.andWhere('projet.id = :projetId', {
        projetId: filtres.projet_id,
      });
    }
    if (organizationId && role !== RoleName.SUPERADMIN) {
      const champOrganisation =
        role === RoleName.MINISTERE
          ? 'projet.ministere_id'
          : 'projet.bailleur_id';
      projetsQb.andWhere(`${champOrganisation} = :organizationId`, {
        organizationId,
      });
    }
    const projets = await projetsQb.getMany();
    const projetIds = projets.map((projet) => projet.id);
    const titresProjet = projets.map((projet) => projet.titre);
    const quotasQb = this.projetRegionRepository
      .createQueryBuilder('pr')
      .leftJoinAndSelect('pr.projet', 'projet');
    if (projetIds.length) {
      quotasQb.andWhere('pr.projet_id IN (:...projetIds)', { projetIds });
    } else if (
      (organizationId && role !== RoleName.SUPERADMIN) ||
      filtres.projet_id
    ) {
      quotasQb.andWhere('1 = 0');
    }
    if (filtres.region?.trim()) {
      if (this.normaliser(filtres.region) === 'non renseignée') {
        quotasQb.andWhere("NULLIF(TRIM(pr.region), '') IS NULL");
      } else {
        quotasQb.andWhere('pr.region ILIKE :region', {
          region: `%${filtres.region.trim()}%`,
        });
      }
    }
    const quotas = await quotasQb.getMany();

    const qb = this.distributionRepository
      .createQueryBuilder('distribution')
      .leftJoinAndSelect('distribution.menage', 'menage');
    this.appliquerDates(qb, 'distribution.date_distribution', filtres);
    if (filtres.region?.trim()) {
      if (this.normaliser(filtres.region) === 'non renseignée') {
        qb.andWhere("NULLIF(TRIM(distribution.region), '') IS NULL");
      } else {
        qb.andWhere('distribution.region ILIKE :region', {
          region: `%${filtres.region.trim()}%`,
        });
      }
    }
    if (projetIds.length) {
      qb.andWhere(
        '(menage.projet_id IN (:...projetIds) OR distribution.nom_projet IN (:...titresProjet))',
        { projetIds, titresProjet },
      );
    } else if (
      (organizationId && role !== RoleName.SUPERADMIN) ||
      filtres.projet_id
    ) {
      qb.andWhere('1 = 0');
    }
    const distributions = await qb.getMany();

    const countByRegion = new Map<string, number>();
    const uniqueMenages = new Set<string>();
    const menagesValides = new Set<string>();
    const distributionsByDate = new Map<string, number>();
    let recettes = 0;

    for (const distribution of distributions) {
      const region = distribution.region?.trim() || 'Non renseignée';
      if (distribution.menage_id) {
        uniqueMenages.add(distribution.menage_id);
        // The current model stores distribution validation on statut_validation
        // and distinguishes it from sales with type_operation.
        if (
          distribution.menage?.type_operation ===
            TypeOperationMenage.DISTRIBUTION &&
          distribution.menage.statut_validation ===
            StatutValidationMenage.VALIDEE
        ) {
          menagesValides.add(distribution.menage_id);
        }
      }
      if (
        distribution.canal === CanalDistribution.SUBVENTIONNE &&
        distribution.prix !== null
      ) {
        recettes += Number(distribution.prix) || 0;
      }
      countByRegion.set(region, (countByRegion.get(region) ?? 0) + 1);
      const date = this.periode(distribution.date_distribution, filtres);
      distributionsByDate.set(date, (distributionsByDate.get(date) ?? 0) + 1);
    }

    const quotaByRegion = new Map<string, number>();
    for (const quota of quotas) {
      const region = quota.region?.trim() || 'Non renseignée';
      quotaByRegion.set(
        region,
        (quotaByRegion.get(region) ?? 0) + quota.quota_foyers,
      );
    }
    const regions = new Set([...quotaByRegion.keys(), ...countByRegion.keys()]);
    const regionsData = Array.from(regions)
      .map((region) => {
        const quota = quotaByRegion.get(region) ?? 0;
        const distributed = countByRegion.get(region) ?? 0;
        return {
          region,
          quota_foyers: quota,
          distributions_effectuees: distributed,
          ecart_distribution_quota: quota - distributed,
        };
      })
      .sort(
        (a, b) =>
          Number(b.distributions_effectuees) -
          Number(a.distributions_effectuees),
      );

    const totalQuota = quotas.reduce(
      (total, quota) => total + quota.quota_foyers,
      0,
    );
    const seriesByDate = Array.from(distributionsByDate.entries())
      .map(([date, count]) => ({ date, count }))
      .sort(this.trierParDate);
    let cumul = 0;
    const progression = seriesByDate.map(({ date, count }) => {
      cumul += count;
      return {
        date,
        distributions_cumulees: cumul,
        cible_quota: this.cibleCumulative(date, totalQuota, projets),
      };
    });

    const cartographieOperations = distributions
      .filter((distribution) =>
        this.aCoordonnees(distribution.latitude, distribution.longitude),
      )
      .map((distribution) => ({
        id: distribution.id,
        latitude: distribution.latitude,
        longitude: distribution.longitude,
        region: distribution.region,
        canal: distribution.canal,
      }));
    const cartographieMenagesParId = new Map<
      string,
      Record<string, string | number | null>
    >();
    for (const distribution of distributions) {
      if (
        distribution.menage_id &&
        distribution.menage?.type_operation ===
          TypeOperationMenage.DISTRIBUTION &&
        distribution.menage.statut_validation ===
          StatutValidationMenage.VALIDEE &&
        this.aCoordonnees(distribution.latitude, distribution.longitude)
      ) {
        cartographieMenagesParId.set(distribution.menage_id, {
          id: distribution.menage_id,
          nom: distribution.menage.nom_chef_menage ?? distribution.beneficiaire,
          latitude: distribution.latitude,
          longitude: distribution.longitude,
          region: distribution.region,
        });
      }
    }
    const cartographieMenages = Array.from(cartographieMenagesParId.values());

    return {
      type_rapport: TypeRapport.MINISTERE,
      filtres: { ...filtres },
      kpis: {
        distributions_effectuees: distributions.length,
        recettes_declarees_subventionnees: Number(recettes.toFixed(2)),
        menages_total_distribution: uniqueMenages.size,
        menages_statut_distribution_validee: menagesValides.size,
        ecart_distribution_quota: totalQuota - distributions.length,
        quota_foyers: totalQuota,
        taux_atteinte_quota:
          totalQuota > 0
            ? Number(((distributions.length / totalQuota) * 100).toFixed(2))
            : 0,
      },
      linecharts: {
        progression_quota: progression,
        rythme_distributions: seriesByDate.map(({ date, count }) => ({
          date,
          distributions_effectuees: count,
        })),
      },
      regions: regionsData,
      cartographie: {
        operations: cartographieOperations,
        menages_valides: cartographieMenages,
        revendeurs: [],
      },
    };
  }

  /**
   * Nombre de retours / rebuts SAV sur la période et la région filtrées.
   * Pour une entreprise : mouvements de ses agents ou portant sur ses produits
   * (lot de l'entreprise ou entrepôt rattaché à l'entreprise).
   */
  private async compterMouvementsSav(
    entite: typeof Retour | typeof Rebut,
    colonneDate: 'date_retour' | 'date_rebut',
    filtres: UnifiedReportFilterDto,
    entrepriseId?: string,
  ): Promise<number> {
    const qb = this.venteRepository.manager
      .getRepository<Retour | Rebut>(entite)
      .createQueryBuilder('mouvement')
      .leftJoin('mouvement.agent', 'agent')
      .leftJoin('mouvement.produit', 'produit')
      .leftJoin('produit.lotProduit', 'lot');
    this.appliquerDates(qb, `mouvement.${colonneDate}`, filtres);
    if (filtres.region?.trim()) {
      if (this.normaliser(filtres.region) === 'non renseignée') {
        qb.andWhere("NULLIF(TRIM(mouvement.region), '') IS NULL");
      } else {
        qb.andWhere('mouvement.region ILIKE :region', {
          region: `%${filtres.region.trim()}%`,
        });
      }
    }
    if (entrepriseId) {
      qb.andWhere(
        '(agent.organizationId = :entrepriseId OR lot.id_entreprise_ref = :entrepriseId OR EXISTS (SELECT 1 FROM entrepots_organizations eo_sav WHERE eo_sav.entrepot_id = produit.entrepot_id AND eo_sav.organization_id = :entrepriseId))',
        { entrepriseId },
      );
    }
    return qb.getCount();
  }

  private appliquerDates<T extends ObjectLiteral>(
    qb: SelectQueryBuilder<T>,
    colonne: string,
    filtres: UnifiedReportFilterDto,
  ): void {
    if (filtres.date_debut) {
      qb.andWhere(`${colonne} >= :dateDebut`, {
        dateDebut: new Date(filtres.date_debut),
      });
    }
    if (filtres.date_fin) {
      const dateFin = new Date(filtres.date_fin);
      if (/^\d{4}-\d{2}-\d{2}$/.test(filtres.date_fin)) {
        dateFin.setDate(dateFin.getDate() + 1);
      }
      qb.andWhere(`${colonne} < :dateFin`, { dateFin });
    }
  }

  private regionVente(vente: Vente): string {
    return (
      vente.region?.trim() ||
      vente.menage?.faritra?.trim() ||
      vente.menage?.region?.trim() ||
      'Non renseignée'
    );
  }

  private aCoordonnees(
    latitude: number | null | undefined,
    longitude: number | null | undefined,
  ): boolean {
    return (
      typeof latitude === 'number' &&
      typeof longitude === 'number' &&
      Number.isFinite(latitude) &&
      Number.isFinite(longitude)
    );
  }

  private periode(
    dateValue: Date | string,
    filtres: UnifiedReportFilterDto,
  ): string {
    const date = new Date(dateValue);
    const dateDebut = filtres.date_debut
      ? new Date(filtres.date_debut)
      : undefined;
    const dateFin = filtres.date_fin ? new Date(filtres.date_fin) : undefined;
    const plageEnJours =
      dateDebut && dateFin
        ? (dateFin.getTime() - dateDebut.getTime()) / 86_400_000
        : Number.POSITIVE_INFINITY;
    return plageEnJours > 90
      ? date.toISOString().slice(0, 7)
      : date.toISOString().slice(0, 10);
  }

  private cibleCumulative(
    dateKey: string,
    quota: number,
    projets: Projet[],
  ): number {
    if (!quota) return 0;
    const date = new Date(dateKey);
    const starts = projets.map(
      (projet) => projet.date_debut_distribution ?? projet.date_creation,
    );
    const ends = projets.map(
      (projet) =>
        projet.date_fin_distribution ??
        projet.date_distribution_prevue ??
        projet.date_creation,
    );
    const debut = starts.length
      ? Math.min(...starts.map((value) => new Date(value).getTime()))
      : date.getTime();
    const fin = ends.length
      ? Math.max(...ends.map((value) => new Date(value).getTime()))
      : debut;
    if (fin <= debut) return date.getTime() >= fin ? quota : 0;
    const progression = Math.min(
      1,
      Math.max(0, (date.getTime() - debut) / (fin - debut)),
    );
    return Number((quota * progression).toFixed(2));
  }

  private trierParDate(
    this: void,
    a: { date?: string | number },
    b: { date?: string | number },
  ): number {
    return String(a.date ?? '').localeCompare(String(b.date ?? ''));
  }

  private normaliserRole(utilisateur: User): RapportRole {
    const raw =
      typeof utilisateur.role === 'string'
        ? utilisateur.role
        : utilisateur.role?.name;
    const role = (raw ?? '').toUpperCase();
    if (role === RoleName.SUPERADMIN) return RoleName.SUPERADMIN;
    if (role === RoleName.RESPONSABLE_ENTREPRISE)
      return RoleName.RESPONSABLE_ENTREPRISE;
    if (role === RoleName.MINISTERE) return RoleName.MINISTERE;
    throw new ForbiddenException(
      'Ce rôle ne peut pas consulter le rapport unifié.',
    );
  }

  private verifierVueAutorisee(type: TypeRapport, role: RapportRole): void {
    if (role === RoleName.SUPERADMIN) return;
    if (
      role === RoleName.RESPONSABLE_ENTREPRISE &&
      type !== TypeRapport.ENTREPRISE
    ) {
      throw new ForbiddenException(
        'Le rôle Responsable Entreprise est limité à la vue ENTREPRISE.',
      );
    }
    if (
      role === RoleName.MINISTERE &&
      type !== TypeRapport.MINISTERE
    ) {
      throw new ForbiddenException(
        'Le rôle Ministère est limité à la vue MINISTERE.',
      );
    }
  }

  private normaliser(value: string | null | undefined): string {
    return (value ?? '').trim().toLocaleLowerCase('fr-FR');
  }

  private lignesExport(
    rapport: UnifiedReportData,
  ): Array<Array<string | number>> {
    const lignes: Array<Array<string | number>> = [
      ['Indicateur', 'Valeur'],
      ...Object.entries(rapport.kpis),
      [],
      ['Graphique', 'Période', 'Indicateur', 'Valeur'],
    ];
    for (const [graphique, points] of Object.entries(rapport.linecharts)) {
      for (const point of points) {
        for (const [indicateur, valeur] of Object.entries(point)) {
          if (indicateur !== 'date') {
            lignes.push([graphique, point.date, indicateur, valeur]);
          }
        }
      }
    }
    lignes.push([], ['Région', ...Object.keys(rapport.regions[0] ?? {})]);
    for (const region of rapport.regions) {
      lignes.push([
        String(region.region),
        ...Object.entries(region)
          .filter(([key]) => key !== 'region')
          .map(([, value]) => value),
      ]);
    }
    return lignes;
  }

  private csvCellule(value: string | number): string {
    const texte = String(value ?? '');
    return /[;"\n\r,]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
  }

  private async genererPdf(rapport: UnifiedReportData): Promise<Buffer> {
    const { default: PDFDocument } = await import('pdfkit');
    const doc = new PDFDocument({ margin: 40 });
    const morceaux: Buffer[] = [];
    doc.on('data', (morceau: Buffer) => morceaux.push(morceau));
    const termine = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(morceaux)));
      doc.on('error', reject);
    });
    doc
      .fontSize(18)
      .text(`Rapport ${rapport.type_rapport}`, { underline: true });
    doc.moveDown().fontSize(12).text('Indicateurs clés');
    for (const [nom, valeur] of Object.entries(rapport.kpis)) {
      doc.text(`${nom} : ${valeur}`);
    }
    doc.moveDown().text('Séries temporelles');
    for (const [graphique, points] of Object.entries(rapport.linecharts)) {
      for (const point of points) {
        const valeurs = Object.entries(point)
          .filter(([key]) => key !== 'date')
          .map(([key, value]) => `${key}: ${value}`)
          .join(' | ');
        doc.text(`${graphique} | ${point.date} | ${valeurs}`);
      }
    }
    doc.moveDown().text('Résultats par région');
    for (const region of rapport.regions) {
      doc.text(
        Object.entries(region)
          .map(([key, value]) => `${key}: ${value}`)
          .join(' | '),
      );
    }
    doc.end();
    return termine;
  }
}
