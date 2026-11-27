import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export enum DecisionResolutionInventaire {
  VALIDE_APRES_REGULARISATION = 'valide_apres_regularisation',
  REJETE = 'rejete',
}

export class ResolveAnomalieInventaireDto {
  @IsEnum(DecisionResolutionInventaire, {
    message:
      'La décision doit être "valide_apres_regularisation" ou "rejete".',
  })
  @IsNotEmpty({ message: 'La décision de résolution est obligatoire.' })
  decision!: DecisionResolutionInventaire;

  @IsString({ message: 'Le commentaire doit être une chaîne de caractères.' })
  @IsNotEmpty({
    message: 'Le compte-rendu / commentaire d’investigation est obligatoire.',
  })
  @MaxLength(2000)
  commentaire!: string;
}