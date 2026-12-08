import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { NOMS_REGIONS_MADAGASCAR } from '../regions-madagascar';

const REGIONS_VALIDE: string[] = [...NOMS_REGIONS_MADAGASCAR];

export class UpdateProjetDto {
  @IsString()
  @IsOptional()
  @MaxLength(200)
  titre?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(24)
  @IsString({ each: true })
  @IsIn(REGIONS_VALIDE, { each: true })
  regions?: string[];

  @IsUUID('all')
  @IsOptional()
  ministere_id?: string;

  @IsString()
  @IsOptional()
  @MaxLength(150)
  nom_ministere?: string;

  @IsUUID('all')
  @IsOptional()
  bailleur_id?: string;

  @IsString()
  @IsOptional()
  @MaxLength(150)
  nom_bailleur?: string;

  @IsUUID('all')
  @IsOptional()
  distribution_id?: string;

  @IsDateString()
  @IsOptional()
  date_distribution_prevue?: string;

  @IsDateString()
  @IsOptional()
  date_debut_distribution?: string;

  @IsDateString()
  @IsOptional()
  date_fin_distribution?: string;
}
