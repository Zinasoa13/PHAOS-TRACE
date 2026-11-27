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
  controle_inventaire_id?: string;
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

    const enregistrée = await this.alerteRepository.save(alerte);

    if (enregistrée.couleur === 'rouge') {
      this.logger.warn(
        `ALERTE ROUGE [${enregistrée.id}] (${enregistrée.type_anomalie}) : ${enregistrée.description}`,
      );
      this.eventEmitter.emit('alerte.rouge.created', enregistrée);
    } else {
      this.eventEmitter.emit('alerte.created', enregistrée);
    }

    return enregistrée;
  }

  async obtenirAlertes(filtres?: {
    statut?: StatutAlerte;
    couleur?: CouleurAlerte;
  }): Promise<Alerte[]> {
    return this.alerteRepository.find({
      where: {
        ...(filtres?.statut ? { statut: filtres.statut } : {}),
        ...(filtres?.couleur ? { couleur: filtres.couleur } : {}),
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