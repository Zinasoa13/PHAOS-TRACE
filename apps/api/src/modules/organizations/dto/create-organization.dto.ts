import {
  IsEnum,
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
  name: string;

  @IsString()
  @IsNotEmpty({ message: "Le code de l'organisation est obligatoire." })
  code: string;

  @IsEnum(OrganizationType, { message: "Type d'organisation invalide." })
  @IsNotEmpty({ message: "Le type d'organisation est obligatoire." })
  type: OrganizationType;

  @IsEmail({}, { message: 'Adresse email invalide.' })
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsString()
  @IsOptional()
  address?: string;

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
