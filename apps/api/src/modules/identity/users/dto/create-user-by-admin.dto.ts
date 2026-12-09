import {
  IsArray,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from 'class-validator';
import { AgentType } from '../../../../common/enums';

/**
 * DTO utilisé par le Superadmin pour créer un compte utilisateur.
 * Le mot de passe temporaire est auto-généré par le serveur et retourné
 * une seule fois dans la réponse HTTP 201 — il n'est jamais stocké en clair.
 */
export class CreateUserByAdminDto {
  /** Nom d'utilisateur unique (optionnel si téléphone fourni pour Agent terrain) */
  @IsOptional()
  @IsString()
  @Length(3, 50, {
    message: "Le nom d'utilisateur doit contenir entre 3 et 50 caractères.",
  })
  username?: string;

  /** Adresse email principale de l'utilisateur (optionnelle si téléphone fourni pour Agent terrain) */
  @IsOptional()
  @IsEmail({}, { message: 'Adresse email invalide.' })
  email?: string;

  /** Prénom de l'utilisateur */
  @IsString()
  @IsNotEmpty({ message: 'Le prénom est obligatoire.' })
  firstName!: string;

  /** Nom de famille de l'utilisateur */
  @IsString()
  @IsNotEmpty({ message: 'Le nom de famille est obligatoire.' })
  lastName!: string;

  /** UUID du rôle attribué (obligatoire) */
  @IsUUID(4, { message: "L'identifiant du rôle doit être un UUID valide." })
  @IsNotEmpty({ message: 'Le rôle est obligatoire.' })
  roleId!: string;

  /** Numéro de téléphone (optionnel) */
  @IsString()
  @IsOptional()
  phoneNumber?: string;

  /** Numéro de téléphone normalisé (authentification PIN mobile) */
  @IsString()
  @IsOptional()
  telephone?: string;

  /** Code PIN mobile (4 à 8 chiffres, stocké uniquement sous forme de hash) */
  @IsString()
  @IsOptional()
  @Matches(/^\d{4,8}$/, {
    message: 'Le code PIN doit contenir entre 4 et 8 chiffres.',
  })
  code_pin?: string;

  /** Adresse du responsable (siège social de l'entreprise le cas échéant) */
  @IsString()
  @IsOptional()
  address?: string;

  /** Sous-rôle fonctionnel (optionnel) */
  @IsString()
  @IsOptional()
  subRole?: string;

  /** UUID de l'organisation de rattachement (optionnel) */
  @IsUUID(4, {
    message: "L'identifiant de l'organisation doit être un UUID valide.",
  })
  @IsOptional()
  organizationId?: string | null;

  /**
   * Projets portés par un compte Ministère/Bailleur.
   * Pour les autres rôles, ce champ est ignoré.
   */
  @IsArray()
  @IsUUID('all', { each: true, message: 'Chaque projet doit être un UUID valide.' })
  @IsOptional()
  projet_ids?: string[];

  /** Type d'agent terrain (optionnel, requis si rôle AGENT_TERRAIN) */
  @IsEnum(AgentType, {
    message: "Type d'agent invalide (INTERNE, REVENDEUR, DISTRIBUTEUR).",
  })
  @IsOptional()
  agentType?: AgentType;

  /** ID du tiers Dolibarr à associer (si déjà connu) */
  @IsString()
  @IsOptional()
  dolibarrTiersId?: string;

  @IsUUID('all')
  @IsOptional()
  lotProduitId?: string;

  @IsUUID('all')
  @IsOptional()
  lot_id?: string;

  // ---- Champs de synchronisation Dolibarr (optionnels) ----
  // Si fournis, le service créera automatiquement un Tiers dans Dolibarr.

  /** Raison sociale / nom du tiers à créer dans Dolibarr */
  @IsString()
  @IsOptional()
  nomTiers?: string;

  /** Type de tiers Dolibarr : 'client' | 'fournisseur' | 'prospect' */
  @IsString()
  @IsOptional()
  typeClient?: string;

  /** Adresse postale du tiers */
  @IsString()
  @IsOptional()
  adresse?: string;

  /** Code postal du tiers */
  @IsString()
  @IsOptional()
  codePostal?: string;

  /** Ville du tiers */
  @IsString()
  @IsOptional()
  ville?: string;

  /** Email du tiers (peut différer de l'email utilisateur) */
  @IsEmail({}, { message: 'Email du tiers invalide.' })
  @IsOptional()
  emailTiers?: string;

  /** Téléphone du tiers */
  @IsString()
  @IsOptional()
  phoneTiers?: string;
}