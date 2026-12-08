import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { NOMS_REGIONS_MADAGASCAR } from '../regions-madagascar';

const REGIONS_VALIDE: string[] = [...NOMS_REGIONS_MADAGASCAR];

export class CreateProjetDto {
  @IsString()
  @IsNotEmpty({ message: 'Le titre du projet est obligatoire.' })
  @MaxLength(200)
  titre!: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsArray()
  @ArrayNotEmpty({ message: 'Au moins une région doit être sélectionnée.' })
  @ArrayMaxSize(24)
  @IsString({ each: true })
  @IsIn(REGIONS_VALIDE, {
    each: true,
    message: 'Chaque région doit faire partie des 24 régions de Madagascar.',
  })
  regions!: string[];

  @IsUUID('all')
  @IsOptional()
  bailleurMinistereId?: string;

  @IsUUID('all')
  @IsOptional()
  bailleur_ministere_id?: string;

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

  @IsUUID('all', { message: 'L’identifiant de distribution doit être un UUID.' })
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
