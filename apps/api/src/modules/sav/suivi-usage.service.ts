import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  CategorieSuiviUsage,
  SuiviUsageSAV,
} from './entities/suivi-usage-sav.entity';
import { Produit } from '../products/entities/produit.entity';
import { Beneficiaire } from '../beneficiaires/entities/beneficiaire.entity';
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
    @InjectRepository(SuiviUsageSAV)
    private readonly suiviRepository: Repository<SuiviUsageSAV>,
    @InjectRepository(Produit)
    private readonly produitRepository: Repository<Produit>,
    @InjectRepository(Beneficiaire)
    private readonly beneficiaireRepository: Repository<Beneficiaire>,
    private readonly eventEmitter: EventEmitter2,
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

  async listerSuivis(): Promise<SuiviUsageSAV[]> {
    return this.suiviRepository.find({
      relations: { produit: true, agent: true },
      order: { date_suivi: 'DESC' },
    });
  }

  async creerSuiviUsage(
    dto: CreateUsageFollowupDto,
    agentId: string,
  ): Promise<SuiviUsageSAV> {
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

    const suivi = await this.suiviRepository.save(
      this.suiviRepository.create({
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
        date_suivi: dto.date_suivi ? new Date(dto.date_suivi) : new Date(),
      }),
    );

    this.eventEmitter.emit('sav.suivi_usage.enregistre', {
      suiviId: suivi.id,
      produitId: produit.id,
      idMenage: suivi.id_menage,
      categorieSuivi: suivi.categorie_suivi,
      satisfactionEtoiles: suivi.satisfaction_etoiles,
      agentId,
    });

    this.logger.log(
      `[SAV SUIVI USAGE] Ménage ${suivi.id_menage} (${suivi.nom_menage}) — ${suivi.categorie_suivi} — ${suivi.satisfaction_etoiles}/5`,
    );

    return suivi;
  }
}
