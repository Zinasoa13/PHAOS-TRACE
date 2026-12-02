import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateOrderDiscrepancyDto {
  @IsString({ message: 'Le motif de l’anomalie doit être une chaîne de caractères.' })
  @IsNotEmpty({ message: 'Le motif de l’anomalie est obligatoire.' })
  @MaxLength(200, { message: 'Le motif ne peut pas dépasser 200 caractères.' })
  motif!: string;

  @Type(() => Number)
  @IsInt({ message: 'La quantité constatée doit être un entier.' })
  @Min(0, { message: 'La quantité constatée ne peut pas être négative.' })
  quantite_constatee!: number;

  @IsOptional()
  @IsString({ message: 'Le commentaire doit être une chaîne de caractères.' })
  @MaxLength(1000, {
    message: 'Le commentaire ne peut pas dépasser 1000 caractères.',
  })
  commentaire?: string;
}