import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MinLength,
} from 'class-validator';
import { AgentType } from '../../../../common/enums';

export class CreateUserDto {
  @IsString()
  @IsNotEmpty({ message: "Le nom d'utilisateur est obligatoire." })
  @Length(3, 50, {
    message: "Le nom d'utilisateur doit contenir entre 3 et 50 caractères.",
  })
  nom_utilisateur!: string;

  @IsEmail({}, { message: 'Adresse email invalide.' })
  @IsNotEmpty({ message: "L'adresse email est obligatoire." })
  email!: string;

  @IsString()
  @IsNotEmpty({ message: 'Le mot de passe est obligatoire.' })
  @MinLength(8, {
    message: 'Le mot de passe doit comporter au moins 8 caractères.',
  })
  mot_de_passe!: string;

  @IsString()
  @IsNotEmpty({ message: 'Le prénom est obligatoire.' })
  prenom!: string;

  @IsString()
  @IsNotEmpty({ message: 'Le nom de famille est obligatoire.' })
  nom!: string;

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
  @IsNotEmpty({ message: 'Le rôle est obligatoire.' })
  id_role!: string;

  @IsUUID(4, {
    message: "L'identifiant de l'organisation doit être un UUID valide.",
  })
  @IsOptional()
  id_organisation?: string | null;

  @IsEnum(AgentType, {
    message: "Type d'agent invalide (INTERNE, REVENDEUR, DISTRIBUTEUR).",
  })
  @IsOptional()
  type_agent?: AgentType;

  @IsUUID('all')
  @IsOptional()
  lot_produit_id?: string;

  @IsUUID('all')
  @IsOptional()
  lot_id?: string;
}