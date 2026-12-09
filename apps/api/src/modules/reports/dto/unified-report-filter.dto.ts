import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';

export enum TypeRapport {
  ENTREPRISE = 'ENTREPRISE',
  MINISTERE = 'MINISTERE',
}

export class UnifiedReportFilterDto {
  @IsEnum(TypeRapport)
  type_rapport!: TypeRapport;

  @IsOptional()
  @IsString()
  @Length(1, 150)
  region?: string;

  @IsOptional()
  @IsDateString()
  date_debut?: string;

  @IsOptional()
  @IsDateString()
  date_fin?: string;

  @IsOptional()
  @IsUUID()
  projet_id?: string;

  @IsOptional()
  @IsUUID()
  entreprise_id?: string;
}
