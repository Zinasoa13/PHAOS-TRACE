import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

/**
 * Payload pour déclarer une anomalie d'écart sur un transfert.
 * Utilisé par POST /api/v1/transfers/:id/anomaly (Tâche 8.6)
 */
export class DeclareTransferAnomalyDto {
  /**
   * Motif obligatoire de la déclaration d'anomalie.
   * Doit décrire la nature de l'écart constaté.
   */
  @IsString()
  @IsNotEmpty({ message: "Le motif de l'anomalie est obligatoire." })
  motif!: string;

  /**
   * Commentaire complémentaire ou plan d'action du Superadmin (facultatif).
   */
  @IsOptional()
  @IsString()
  commentaire?: string;

  /**
   * Si `true`, permet de déclarer une anomalie même en l'absence d'écart
   * de quantité (cas de non-conformité qualitative ou documentaire).
   */
  @IsOptional()
  @IsBoolean()
  forcer_anomalie?: boolean;
}
