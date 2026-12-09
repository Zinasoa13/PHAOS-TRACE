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
  prenom?: string;

  @IsString()
  @IsOptional()
  nom?: string;

  @IsString()
  @IsOptional()
  telephone?: string;

  @IsString()
  @IsOptional()
  sous_role?: string;

  @IsString()
  @IsOptional()
  dolibarr_tiers_id?: string;

  @IsUUID(4, { message: "L'identifiant du rôle doit être un UUID valide." })
  @IsOptional()
  id_role?: string;

  @IsUUID(4, { message: "L'identifiant de l'organisation doit être un UUID valide." })
  @IsOptional()
  id_organisation?: string | null;

  /** Projets portés par un compte Ministère/Bailleur (liste exacte). */
  @IsArray()
  @IsUUID('all', { each: true, message: 'Chaque projet doit être un UUID valide.' })
  @IsOptional()
  projet_ids?: string[];

  @IsEnum(AgentType, { message: "Type d'agent invalide." })
  @IsOptional()
  type_agent?: AgentType;

  @IsBoolean()
  @IsOptional()
  est_actif?: boolean;

  @IsBoolean()
  @IsOptional()
  est_suspendu?: boolean;
}
