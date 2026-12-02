import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { DolibarrService } from '../dolibarr/dolibarr.service';
import { Expedition } from '../../expeditions/entities/expedition.entity';

export type DolibarrSyncJobType =
  | 'PASSER_COMMANDE_EN_EXPEDITION'
  | 'MARQUER_COMMANDE_DELIVREE_BL'
  | 'DECREMENTER_STOCK_DEFINITIF';

export interface DolibarrSyncJobPayload {
  commandeId: string;
  expeditionId?: string;
  dolibarrRef: string;
  unitesEnTransit?: number;
  referencesProduits?: string[];
  quantiteLivree?: number;
  referenceRecepisse?: string;
  nomReceptionnaire?: string;
  bonLivraisonRef?: string | null;
  quantiteDeduite?: number;
}

export interface DolibarrSyncJob {
  id: string;
  type: DolibarrSyncJobType;
  payload: DolibarrSyncJobPayload;
  tentatives: number;
  maxTentatives: number;
  prochaineTentativeAt: number;
  derniereErreur?: string;
  creeAt: Date;
}

@Injectable()
export class DolibarrSyncQueue implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DolibarrSyncQueue.name);
  private readonly jobs: DolibarrSyncJob[] = [];
  private timer: NodeJS.Timeout | null = null;
  private isProcessing = false;

  constructor(
    private readonly dolibarrService: DolibarrService,
    @InjectRepository(Expedition)
    private readonly expeditionRepository: Repository<Expedition>,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.traiterFileAttente();
    }, 15_000);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  enfilerPassageEnExpedition(
    payload: DolibarrSyncJobPayload,
    erreurInitiale?: string,
  ): DolibarrSyncJob {
    const job: DolibarrSyncJob = {
      id: randomUUID(),
      type: 'PASSER_COMMANDE_EN_EXPEDITION',
      payload,
      tentatives: 0,
      maxTentatives: 10,
      prochaineTentativeAt: Date.now() + 10_000,
      derniereErreur: erreurInitiale,
      creeAt: new Date(),
    };

    this.jobs.push(job);
    this.logger.warn(
      `[DolibarrSyncQueue] Job ${job.id} (EXPEDITION) mis en file pour commande "${payload.dolibarrRef}"${erreurInitiale ? ` — raison : ${erreurInitiale}` : ''}`,
    );

    return job;
  }

  enfilerLivraisonEtBonLivraison(
    payload: DolibarrSyncJobPayload,
    erreurInitiale?: string,
  ): DolibarrSyncJob {
    const job: DolibarrSyncJob = {
      id: randomUUID(),
      type: 'MARQUER_COMMANDE_DELIVREE_BL',
      payload,
      tentatives: 0,
      maxTentatives: 10,
      prochaineTentativeAt: Date.now() + 10_000,
      derniereErreur: erreurInitiale,
      creeAt: new Date(),
    };

    this.jobs.push(job);
    this.logger.warn(
      `[DolibarrSyncQueue] Job ${job.id} (LIVRAISON/BL) mis en file pour commande "${payload.dolibarrRef}"${erreurInitiale ? ` — raison : ${erreurInitiale}` : ''}`,
    );

    return job;
  }

  enfilerDecrementStockDefinitif(
    payload: DolibarrSyncJobPayload,
    erreurInitiale?: string,
  ): DolibarrSyncJob {
    const job: DolibarrSyncJob = {
      id: randomUUID(),
      type: 'DECREMENTER_STOCK_DEFINITIF',
      payload,
      tentatives: 0,
      maxTentatives: 10,
      prochaineTentativeAt: Date.now() + 10_000,
      derniereErreur: erreurInitiale,
      creeAt: new Date(),
    };

    this.jobs.push(job);
    this.logger.warn(
      `[DolibarrSyncQueue] Job ${job.id} (DECREMENT_STOCK) mis en file pour commande "${payload.dolibarrRef}"${erreurInitiale ? ` — raison : ${erreurInitiale}` : ''}`,
    );

    return job;
  }

  listerJobsEnAttente(): DolibarrSyncJob[] {
    return [...this.jobs];
  }

  async traiterFileAttente(): Promise<void> {
    if (this.isProcessing || this.jobs.length === 0) {
      return;
    }

    this.isProcessing = true;
    const maintenant = Date.now();

    try {
      for (let i = this.jobs.length - 1; i >= 0; i -= 1) {
        const job = this.jobs[i];
        if (job.prochaineTentativeAt > maintenant) {
          continue;
        }

        job.tentatives += 1;

        try {
          if (job.type === 'PASSER_COMMANDE_EN_EXPEDITION') {
            await this.dolibarrService.passerCommandeEnExpedition(
              job.payload.commandeId,
              job.payload.dolibarrRef,
              {
                unitesEnTransit: job.payload.unitesEnTransit,
                referencesProduits: job.payload.referencesProduits,
              },
            );
          } else if (job.type === 'MARQUER_COMMANDE_DELIVREE_BL') {
            const blResultat =
              await this.dolibarrService.marquerCommandeDelivreeEtRecupererBL(
                job.payload.commandeId,
                job.payload.dolibarrRef,
                {
                  quantiteLivree: job.payload.quantiteLivree,
                  referenceRecepisse: job.payload.referenceRecepisse,
                  nomReceptionnaire: job.payload.nomReceptionnaire,
                },
              );

            if (job.payload.expeditionId && blResultat.bonLivraisonRef) {
              await this.expeditionRepository.update(
                { id: job.payload.expeditionId },
                {
                  bon_livraison_ref: blResultat.bonLivraisonRef,
                  bon_livraison_url: blResultat.bonLivraisonUrl ?? null,
                },
              );
            }
          } else if (job.type === 'DECREMENTER_STOCK_DEFINITIF') {
            await this.dolibarrService.decrementerStockDefinitif(
              job.payload.commandeId,
              job.payload.dolibarrRef,
              {
                bonLivraisonRef: job.payload.bonLivraisonRef,
                quantiteDeduite: job.payload.quantiteDeduite,
                referencesProduits: job.payload.referencesProduits,
              },
            );
          }

          this.logger.log(
            `[DolibarrSyncQueue] Job ${job.id} (${job.type}) synchronisé avec succès pour commande "${job.payload.dolibarrRef}" (tentative ${job.tentatives}).`,
          );
          this.jobs.splice(i, 1);
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          job.derniereErreur = message;

          if (job.tentatives >= job.maxTentatives) {
            this.logger.error(
              `[DolibarrSyncQueue] Job ${job.id} abandonné après ${job.tentatives} tentatives pour "${job.payload.dolibarrRef}" : ${message}`,
            );
            this.jobs.splice(i, 1);
          } else {
            const delaiMs = Math.min(300_000, 15_000 * 2 ** (job.tentatives - 1));
            job.prochaineTentativeAt = Date.now() + delaiMs;
            this.logger.warn(
              `[DolibarrSyncQueue] Nouvelle tentative ${job.tentatives}/${job.maxTentatives} pour job ${job.id} dans ${Math.round(delaiMs / 1000)}s.`,
            );
          }
        }
      }
    } finally {
      this.isProcessing = false;
    }
  }
}