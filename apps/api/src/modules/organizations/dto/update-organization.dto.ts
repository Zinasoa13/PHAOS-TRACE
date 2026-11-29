import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  CreateCompanyProfileDto,
  CreateMinistryProfileDto,
  CreateDonorProfileDto,
} from './profiles.dto';

export class UpdateOrganizationDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsEmail({}, { message: 'Adresse email invalide.' })
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  phone?: string;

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

  @IsString()
  @IsOptional()
  dolibarrTiersId?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ValidateNested()
  @Type(() => CreateCompanyProfileDto)
  @IsOptional()
  companyProfile?: CreateCompanyProfileDto;

  @ValidateNested()
  @Type(() => CreateMinistryProfileDto)
  @IsOptional()
  ministryProfile?: CreateMinistryProfileDto;

  @ValidateNested()
  @Type(() => CreateDonorProfileDto)
  @IsOptional()
  donorProfile?: CreateDonorProfileDto;
}
