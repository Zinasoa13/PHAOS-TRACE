import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  Alerte,
  CouleurAlerte,
  GraviteAlerte,
  StatutAlerte,
} from '../entities/alerte.entity';

export interface CreerAlerteInput {
  type_anomalie: string;
  gravite: GraviteAlerte;
  couleur: CouleurAlerte;
  description: string;
  code_qr_id?: string;
  numero_serie?: string;
  produit_id?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AlertesService {
  private readonly logger = new Logger(AlertesService.name);

  constructor(
    @InjectRepository(Alerte)
    private readonly alerteRepository: Repository<Alerte>,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async creerAlerte(input: CreerAlerteInput): Promise<Alerte> {
    const alerte = this.alerteRepository.create({
      ...input,
      statut: 'ouverte',
      date_detection: new Date(),
    });

    const enregistree = await this.alerteRepository.save(alerte);

    if (enregistree.couleur === 'rouge') {
      this.logger.warn(
        `ALERTE ROUGE [${enregistree.id}] (${enregistree.type_anomalie}) : ${enregistree.description}`,
      );
      this.eventEmitter.emit('alerte.rouge.created', enregistree);
    } else {
      this.eventEmitter.emit('alerte.created', enregistree);
    }

    return enregistree;
  }

  async obtenirAlertes(filtres?: {
    statut?: StatutAlerte;
    couleur?: CouleurAlerte;
    typeAnomalie?: string;
  }): Promise<Alerte[]> {
    return this.alerteRepository.find({
      where: {
        ...(filtres?.statut ? { statut: filtres.statut } : {}),
        ...(filtres?.couleur ? { couleur: filtres.couleur } : {}),
        ...(filtres?.typeAnomalie ? { type_anomalie: filtres.typeAnomalie } : {}),
      },
      order: { date_detection: 'DESC' },
    });
  }

  async changerStatut(
    id: string,
    statut: StatutAlerte,
  ): Promise<Alerte> {
    const alerte = await this.alerteRepository.findOne({ where: { id } });
    if (!alerte) {
      throw new NotFoundException(`Alerte "${id}" introuvable.`);
    }

    alerte.statut = statut;
    if (statut === 'resolue') {
      alerte.date_resolution = new Date();
    }

    return this.alerteRepository.save(alerte);
  }
}
