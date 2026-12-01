import {
  IsEnum,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsEmail,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { OrganizationType } from '../../../common/enums';
import {
  CreateCompanyProfileDto,
  CreateMinistryProfileDto,
  CreateDonorProfileDto,
} from './profiles.dto';

export class CreateOrganizationDto {
  @IsString()
  @IsNotEmpty({ message: "Le nom de l'organisation est obligatoire." })
  name!: string;

  @IsString()
  @IsNotEmpty({ message: "Le code de l'organisation est obligatoire." })
  code!: string;

  @IsEnum(OrganizationType, { message: "Type d'organisation invalide." })
  @IsNotEmpty({ message: "Le type d'organisation est obligatoire." })
  type!: OrganizationType;

  @IsEmail({}, { message: 'Adresse email invalide.' })
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  /** Siège social (alias : `siege_social`) */
  @IsString()
  @IsOptional()
  address?: string;

  @IsString()
  @IsOptional()
  formeJuridique?: string;

  @IsString()
  @IsOptional()
  activite?: string;

  @IsString()
  @IsOptional()
  responsableNom?: string;

  @IsString()
  @IsOptional()
  contactResponsable?: string;

  /** Identifiant du tiers Dolibarr si l'entreprise a déjà été synchronisée */
  @IsString()
  @IsOptional()
  dolibarrTiersId?: string;

  /** Type de tiers Dolibarr (défaut : `entreprise`) */
  @IsString()
  @IsOptional()
  typeClient?: string;

  /**
   * Demande la synchronisation vers Dolibarr lors de la création.
   * Optionnel pour ne pas casser les créations d'organisations sans Dolibarr.
   */
  @IsBoolean()
  @IsOptional()
  synchroniserDolibarr?: boolean;

  @ValidateIf((o) => o.type === OrganizationType.COMPANY)
  @ValidateNested()
  @Type(() => CreateCompanyProfileDto)
  @IsOptional()
  companyProfile?: CreateCompanyProfileDto;

  @ValidateIf((o) => o.type === OrganizationType.MINISTRY)
  @ValidateNested()
  @Type(() => CreateMinistryProfileDto)
  @IsOptional()
  ministryProfile?: CreateMinistryProfileDto;

  @ValidateIf((o) => o.type === OrganizationType.DONOR)
  @ValidateNested()
  @Type(() => CreateDonorProfileDto)
  @IsOptional()
  donorProfile?: CreateDonorProfileDto;
}