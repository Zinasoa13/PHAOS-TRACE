import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  CanalDistribution,
  StatutPaiementDistribution,
} from '../entities/distribution.entity/distribution.entity';

export class CreateDistributionDto {
  @IsOptional()
  @IsUUID('all', { message: 'produit_id doit être un UUID valide.' })
  produit_id?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  code_qr?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  numero_serie?: string;

  @IsEnum(CanalDistribution, { message: 'canal doit être gratuit ou subventionne.' })
  canal!: CanalDistribution;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  beneficiaire!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  nom_beneficiaire!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  prenom_beneficiaire!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  piece_identite!: string;

  @IsOptional()
  @IsUUID('all', { message: 'projet_id doit être un UUID valide.' })
  projet_id?: string;

  @IsOptional()
  @IsUUID('all', { message: 'beneficiaire_id doit être un UUID valide.' })
  beneficiaire_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  nom_projet?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  type_projet!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  responsable_financement?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  responsable_distributeur?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  region!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  commune!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  district!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  localite!: string;

  @ValidateIf((dto: CreateDistributionDto) => dto.canal === CanalDistribution.SUBVENTIONNE)
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0.01)
  prix!: number;

  @ValidateIf((dto: CreateDistributionDto) => dto.canal === CanalDistribution.SUBVENTIONNE)
  @IsIn([StatutPaiementDistribution.EN_ATTENTE, StatutPaiementDistribution.PAYE], {
    message: 'statut_paiement est obligatoire et doit être en_attente ou paye pour une distribution subventionnée.',
  })
  statut_paiement!: StatutPaiementDistribution;

  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @IsLatitude()
  latitude!: number;

  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @IsLongitude()
  longitude!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(100_000)
  precision_gps?: number;

  @IsDateString({}, { message: 'date_capture_appareil doit être une date ISO valide.' })
  date_capture_appareil!: string;
}
