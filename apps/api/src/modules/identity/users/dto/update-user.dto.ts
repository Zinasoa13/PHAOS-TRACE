import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { AgentType } from '../../../../common/enums';

export class UpdateUserDto {
  @IsEmail({}, { message: 'Adresse email invalide.' })
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  firstName?: string;

  @IsString()
  @IsOptional()
  lastName?: string;

  @IsString()
  @IsOptional()
  phoneNumber?: string;

  @IsString()
  @IsOptional()
  subRole?: string;

  @IsString()
  @IsOptional()
  sous_role?: string;

  @IsString()
  @IsOptional()
  dolibarrTiersId?: string;

  @IsString()
  @IsOptional()
  dolibarr_tiers_id?: string;

  @IsUUID(4, { message: "L'identifiant du rôle doit être un UUID valide." })
  @IsOptional()
  roleId?: string;

  @IsUUID(4, { message: "L'identifiant de l'organisation doit être un UUID valide." })
  @IsOptional()
  organizationId?: string | null;

  /** Projets portés par un compte Ministère/Bailleur (liste exacte). */
  @IsArray()
  @IsUUID('all', { each: true, message: 'Chaque projet doit être un UUID valide.' })
  @IsOptional()
  projet_ids?: string[];

  @IsEnum(AgentType, { message: "Type d'agent invalide." })
  @IsOptional()
  agentType?: AgentType;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsBoolean()
  @IsOptional()
  isSuspended?: boolean;
}
