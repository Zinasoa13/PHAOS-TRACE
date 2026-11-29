import {
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

/**
 * Source de l'événement déclencheur du calcul de risque.
 */
export type SourceRisque =
  | 'ECART_TRANSFERT'
  | 'INVENTAIRE'
  | 'NON_CONFORMITE'
  | 'ALERTE_GEOGRAPHIQUE';

/**
 * Sens de l'écart constaté.
 */
export type SensEcart = 'manquant' | 'excedentaire' | 'conforme';

/**
 * DTO d'entrée pour le moteur de scoring de risque (Tâche 8.6).
 * Utilisé par `RisqueService.evaluerRisqueEcartTransfert()`.
 */
export class EvaluerRisqueDto {
  /**
   * Source de l'événement : type de contexte dans lequel le risque est calculé.
   */
  @IsString()
  @IsNotEmpty()
  source!: SourceRisque;

  /**
   * Identifiant du transfert concerné (UUID).
   */
  @IsOptional()
  @IsUUID()
  transfert_id?: string;

  /**
   * Identifiants des produits impliqués.
   */
  @IsOptional()
  @IsArray()
  @IsUUID(undefined, { each: true })
  produit_ids?: string[];

  /**
   * Identifiant de l'entrepôt concerné.
   */
  @IsOptional()
  @IsUUID()
  entrepot_id?: string;

  /**
   * Volume absolu de l'écart (nombre d'unités, toujours positif).
   */
  @IsNumber()
  @Min(0)
  delta!: number;

  /**
   * Sens de l'écart : manquant (réception < expédition), excédentaire ou conforme.
   */
  @IsOptional()
  @IsString()
  sens?: SensEcart;

  /**
   * Motif de l'anomalie transmis par l'opérateur.
   */
  @IsOptional()
  @IsString()
  motif?: string;
}
