import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  CategorieSuiviUsage,
  SuiviUsageSAV,
} from './entities/suivi-usage-sav.entity';
import { Produit } from '../products/entities/produit.entity';
import { Beneficiaire } from '../beneficiaires/entities/beneficiaire.entity';
import { Garantie } from '../garanties/entities/garantie.entity';
import { Alerte, TypeAnomalie } from '../alertes/entities/alerte.entity';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../../common/enums';
import { ENTREPOT_DEFAUT_ID } from '../entrepots/entities/entrepot.entity';
import { RetoursService } from './retours.service';
import { RebutsService } from './rebuts.service';
import { CreateUsageFollowupDto } from './dto/create-usage-followup.dto';

export interface MenageBeneficiaireOption {
  id_menage: string;
  nom_menage: string;
  produit_id?: string | null;
  numero_serie?: string | null;
}

@Injectable()
export class SuiviUsageService {
  private readonly logger = new Logger(SuiviUsageService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(SuiviUsageSAV)
    private readonly suiviRepository: Repository<SuiviUsageSAV>,
    @InjectRepository(Produit)
    private readonly produitRepository: Repository<Produit>,
    @InjectRepository(Beneficiaire)
    private readonly beneficiaireRepository: Repository<Beneficiaire>,
    @InjectRepository(Garantie)
    private readonly garantieRepository: Repository<Garantie>,
    private readonly eventEmitter: EventEmitter2,
    private readonly auditService: AuditService,
    private readonly retoursService: RetoursService,
    private readonly rebutsService: RebutsService,
  ) {}

  async listerMenagesBeneficiaires(): Promise<MenageBeneficiaireOption[]> {
    const beneficiaires = await this.beneficiaireRepository.find({
      relations: { produit: true },
      order: { date_creation: 'DESC' },
      take: 200,
    });

    return beneficiaires
      .filter((b) => b.produit_id || b.achat_validee)
      .map((b) => ({
        id_menage: b.numero_serie || b.id,
        nom_menage:
          b.nom_chef_menage ||
          b.anarana_sy_fanampiny_loham_pianakaviana ||
          b.nom ||
          'Ménage',
        produit_id: b.produit_id ?? null,
        numero_serie: b.produit?.numero_serie ?? null,
      }));
  }

  async listerSuivis(): Promise<
    Array<SuiviUsageSAV & { garantie?: Garantie | null }>
  > {
    const suivis = await this.suiviRepository.find({
      relations: { produit: true, agent: true },
      order: { date_suivi: 'DESC' },
    });
    const garanties = await this.garantieRepository.find();
    const garParProduit = new Map<string, Garantie>();
    for (const g of garanties) {
      garParProduit.set(g.produit_id, g);
    }
    return suivis.map((s) =>
      Object.assign(s, { garantie: garParProduit.get(s.produit_id) ?? null }),
    );
  }

  async obtenirStatistiques() {
    const suivis = await this.suiviRepository.find();
    const total = suivis.length;
    const sensibilisations = suivis.filter(
      (s) => s.sensibilisation_realisee,
    ).length;
    const incidents = suivis.filter(
      (s) => s.categorie_suivi === CategorieSuiviUsage.INCIDENT,
    ).length;
    const moyenneSatisfaction =
      total > 0
        ? Math.round(
            (suivis.reduce((acc, s) => acc + s.satisfaction_etoiles, 0) /
              total) *
              100,
          ) / 100
        : 0;

    return {
      total,
      sensibilisations_realisees: sensibilisations,
      incidents_declares: incidents,
      moyenne_satisfaction: moyenneSatisfaction,
    };
  }

  async creerSuiviUsage(
    dto: CreateUsageFollowupDto,
    agentId: string,
  ): Promise<SuiviUsageSAV & { garantie?: Garantie | null }> {
    const produit = dto.produit_id
      ? await this.produitRepository.findOne({ where: { id: dto.produit_id } })
      : await this.produitRepository.findOne({
          where: { numero_serie: dto.numero_serie?.trim() },
        });

    if (!produit) {
      throw new NotFoundException(
        'Produit introuvable avec cet identifiant ou numéro de série.',
      );
    }

    const garantie = await this.garantieRepository.findOne({
      where: { produit_id: produit.id },
    });
    const horodatageServeur = new Date();

    const suivi = await this.dataSource.transaction(async (manager) => {
      const suiviRepo = manager.getRepository(SuiviUsageSAV);
      const alerteRepo = manager.getRepository(Alerte);

      const saved = await suiviRepo.save(
        suiviRepo.create({
          produit_id: produit.id,
          agent_id: agentId,
          id_menage: dto.id_menage.trim(),
          nom_menage: dto.nom_menage.trim(),
          sensibilisation_realisee: dto.sensibilisation_realisee,
          categorie_suivi: dto.categorie_suivi,
          detail_utilisation:
            dto.categorie_suivi === CategorieSuiviUsage.UTILISATION
              ? dto.detail_utilisation ?? null
              : null,
          detail_incident:
            dto.categorie_suivi === CategorieSuiviUsage.INCIDENT
              ? dto.detail_incident ?? null
              : null,
          satisfaction_etoiles: dto.satisfaction_etoiles,
          latitude: dto.latitude,
          longitude: dto.longitude,
          date_suivi: horodatageServeur,
        }),
      );

      if (dto.categorie_suivi === CategorieSuiviUsage.INCIDENT) {
        await alerteRepo.save(
          alerteRepo.create({
            produit_id: produit.id,
            type_anomalie: TypeAnomalie.INCIDENT_SUIVI_USAGE,
            gravite: 'moyenne',
            couleur: 'orange',
            statut: 'ouverte',
            description: `Incident SAV signalé lors du suivi d'usage (${dto.detail_incident ?? 'incident'}) pour le produit ${produit.numero_serie} (ménage ${saved.id_menage} - ${saved.nom_menage}).`,
            notification_superadmin_envoyee: true,
            date_notification_superadmin: horodatageServeur,
            date_detection: horodatageServeur,
            metadata: {
              section: 'SUIVI_USAGE',
              suivi_id: saved.id,
              garantie_id: garantie?.id ?? null,
              detail_incident: dto.detail_incident ?? null,
              satisfaction_etoiles: saved.satisfaction_etoiles,
              latitude: saved.latitude,
              longitude: saved.longitude,
            },
          }),
        );
      }

      return saved;
    });

    await this.auditService.log({
      userId: agentId,
      action: AuditAction.USER_UPDATE,
      entity: 'SuiviUsageSAV',
      entityId: suivi.id,
      details: {
        section: 'SUIVI_USAGE',
        produit_id: produit.id,
        numero_serie: produit.numero_serie,
        garantie_id: garantie?.id ?? null,
        id_menage: suivi.id_menage,
        nom_menage: suivi.nom_menage,
        sensibilisation_realisee: suivi.sensibilisation_realisee,
        categorie_suivi: suivi.categorie_suivi,
        detail_utilisation: suivi.detail_utilisation,
        detail_incident: suivi.detail_incident,
        satisfaction_etoiles: suivi.satisfaction_etoiles,
        latitude: suivi.latitude,
        longitude: suivi.longitude,
        date_suivi: suivi.date_suivi,
      },
    });

    this.eventEmitter.emit('sav.suivi_usage.enregistre', {
      suiviId: suivi.id,
      produitId: produit.id,
      garantieId: garantie?.id ?? null,
      idMenage: suivi.id_menage,
      nomMenage: suivi.nom_menage,
      sensibilisationRealisee: suivi.sensibilisation_realisee,
      categorieSuivi: suivi.categorie_suivi,
      detailUtilisation: suivi.detail_utilisation,
      detailIncident: suivi.detail_incident,
      satisfactionEtoiles: suivi.satisfaction_etoiles,
      latitude: suivi.latitude,
      longitude: suivi.longitude,
      dateSuivi: suivi.date_suivi,
      agentId,
    });

    this.logger.log(
      `[SAV SUIVI USAGE] Ménage ${suivi.id_menage} (${suivi.nom_menage}) — ${suivi.categorie_suivi} — ${suivi.satisfaction_etoiles}/5`,
    );

    return Object.assign(suivi, { garantie: garantie ?? null });
  }

  async arbitrerSuiviUsage(
    suiviId: string,
    payload: {
      decision: 'retour' | 'rebut';
      motif_decision: string;
      entrepot_id?: string;
    },
    superadminId: string,
  ) {
    const suivi = await this.suiviRepository.findOne({
      where: { id: suiviId },
      relations: { produit: true },
    });
    if (!suivi) {
      throw new NotFoundException(`Suivi d'usage "${suiviId}" introuvable.`);
    }

    const entrepotId =
      payload.entrepot_id ||
      suivi.produit?.entrepot_id ||
      ENTREPOT_DEFAUT_ID;
    const motif =
      payload.motif_decision?.trim() ||
      `Arbitrage Superadmin (${payload.decision})`;
    const dateArbitrage = new Date();

    const resultat =
      payload.decision === 'retour'
        ? await this.retoursService.creerRetour(
            {
              produit_id: suivi.produit_id,
              motif: `Arbitrage SAV (*Retour) : ${motif}`,
              entrepot_id: entrepotId,
              latitude: suivi.latitude,
              longitude: suivi.longitude,
              photos_urls: ['/uploads/sav/arbitrage-retour.jpg'],
            },
            [],
            superadminId,
          )
        : await this.rebutsService.creerRebut(
            {
              produit_id: suivi.produit_id,
              motif: `Arbitrage SAV (*Rebut) : ${motif}`,
              entrepot_id: entrepotId,
              latitude: suivi.latitude,
              longitude: suivi.longitude,
              photos_urls: ['/uploads/sav/arbitrage-rebut.jpg'],
            },
            [],
            superadminId,
          );

    await this.auditService.log({
      userId: superadminId,
      action: AuditAction.USER_UPDATE,
      entity: 'SuiviUsageSAV',
      entityId: suivi.id,
      details: {
        section: 'SAV_ARBITRAGE',
        decision: payload.decision,
        motif_decision: motif,
        administrateur_id: superadminId,
        date_arbitrage: dateArbitrage,
        produit_id: suivi.produit_id,
      },
    });

    this.eventEmitter.emit('sav.arbitrage.effectue', {
      suiviId: suivi.id,
      decision: payload.decision,
      motifDecision: motif,
      administrateurId: superadminId,
      dateArbitrage,
    });

    return {
      suiviId: suivi.id,
      decision: payload.decision,
      motif_decision: motif,
      administrateur_id: superadminId,
      date_arbitrage: dateArbitrage,
      resultat,
    };
  }
}
