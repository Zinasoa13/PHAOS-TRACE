import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

/**
 * Payload pour la procédure de régularisation arbitrée d'un transfert en anomalie.
 * Endpoint : POST /api/v1/transfers/:id/resolve (Tâche 8.7)
 */
export class ResolveTransferDto {
  /**
   * Procès-verbal de régularisation ou justification formelle de la décision du Superadmin (obligatoire).
   */
  @IsString({ message: 'Le procès-verbal de régularisation doit être une chaîne de caractères.' })
  @IsNotEmpty({ message: 'Le procès-verbal de régularisation ou justification est obligatoire.' })
  proces_verbal_regularisation!: string;

  /**
   * Alias de commodité pour le procès-verbal ou justification.
   */
  @IsOptional()
  @IsString()
  justification?: string;

  /**
   * Quantité retenue définitivement après arbitrage (optionnelle, défaut: quantité reçue constatée).
   */
  @IsOptional()
  @IsInt({ message: 'La quantité retenue doit être un nombre entier.' })
  @Min(0, { message: 'La quantité retenue ne peut pas être négative.' })
  quantite_retenue?: number;

  /**
   * Commentaire complémentaire d'instruction (facultatif).
   */
  @IsOptional()
  @IsString()
  commentaire?: string;
}

/**
 * Payload pour la procédure de blocage définitif d'un transfert en litige.
 * Endpoint : POST /api/v1/transfers/:id/block (Tâche 8.7)
 */
export class BlockTransferDto {
  /**
   * Justification textuelle obligatoire de la décision de blocage irrévocable.
   */
  @IsString({ message: 'La justification du blocage doit être une chaîne de caractères.' })
  @IsNotEmpty({ message: 'Une justification textuelle obligatoire doit être fournie pour bloquer le transfert.' })
  justification!: string;

  /**
   * Alias facultatif pour le motif du blocage.
   */
  @IsOptional()
  @IsString()
  motif?: string;

  /**
   * Commentaire ou consigne de contentieux logistique (facultatif).
   */
  @IsOptional()
  @IsString()
  commentaire?: string;
}
