import { Injectable, Logger } from '@nestjs/common';
import { EvaluerRisqueDto, SensEcart } from '../dto/evaluer-risque.dto';

export interface ResultatEvaluationRisque {
  scoreRisque: number;
  couleur: 'vert' | 'orange' | 'rouge';
  niveau: 'faible' | 'modere' | 'majeur' | 'critique';
  detail: string;
}

@Injectable()
export class RiskService {
  private readonly logger = new Logger(RiskService.name);

  /**
   * Évalue le score de risque pour un écart de transfert ou un événement de stock.
   * Règles de pondération (Tâche 8.6) :
   * - delta === 0 : Score 0 (vert / faible / conforme)
   * - delta < 5 : Score 35 (orange / modéré)
   * - 5 <= delta < 10 : Score 65 (orange / majeur)
   * - delta >= 10 : Score 90 (rouge / critique)
   * Si la source est 'ECART_TRANSFERT' avec delta > 0 et sens 'manquant',
   * la sévérité est majorée vers 'rouge' si delta >= 5.
   */
  async evaluerRisqueEcartTransfert(
    dto: EvaluerRisqueDto,
  ): Promise<ResultatEvaluationRisque> {
    const delta = Math.abs(dto.delta ?? 0);
    const sens: SensEcart = dto.sens ?? (delta === 0 ? 'conforme' : 'manquant');

    if (delta === 0) {
      return {
        scoreRisque: 0,
        couleur: 'vert',
        niveau: 'faible',
        detail: 'Quantités conformes entre expédition et réception.',
      };
    }

    let score = 30;
    let couleur: 'vert' | 'orange' | 'rouge' = 'orange';
    let niveau: 'faible' | 'modere' | 'majeur' | 'critique' = 'modere';

    if (delta >= 10) {
      score = 90;
      couleur = 'rouge';
      niveau = 'critique';
    } else if (delta >= 5) {
      score = sens === 'manquant' ? 75 : 60;
      couleur = sens === 'manquant' ? 'rouge' : 'orange';
      niveau = 'majeur';
    } else {
      score = 35;
      couleur = 'orange';
      niveau = 'modere';
    }

    const detailSens =
      sens === 'manquant'
        ? `${delta} unité(s) manquante(s)`
        : `${delta} unité(s) excédentaire(s)`;

    const detail = `Écart de transfert détecté : ${detailSens}. Niveau de risque évalué à ${score}/100 (${couleur.toUpperCase()}).`;

    this.logger.warn(
      `[RisqueService] Évaluation risque transfert ${dto.transfert_id ?? 'N/A'} : score=${score}, couleur=${couleur}, delta=${delta} (${sens})`,
    );

    return {
      scoreRisque: score,
      couleur,
      niveau,
      detail,
    };
  }
}

export { RiskService as RisqueService };
