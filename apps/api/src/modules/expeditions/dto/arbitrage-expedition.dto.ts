import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class TraiterExpeditionDto {
  @IsString({ message: 'Le PV d’arbitrage doit être une chaîne de caractères.' })
  @IsNotEmpty({ message: 'Le PV d’arbitrage est obligatoire.' })
  @MaxLength(300)
  pv_arbitrage!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'La quantité validée doit être un entier.' })
  @Min(0, { message: 'La quantité validée ne peut pas être négative.' })
  quantite_validee?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  commentaire?: string;
}

export class BloquerExpeditionDto {
  @IsString({ message: 'La justification doit être une chaîne de caractères.' })
  @IsNotEmpty({ message: 'La justification du blocage est obligatoire.' })
  @MaxLength(500)
  justification!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  commentaire?: string;
}