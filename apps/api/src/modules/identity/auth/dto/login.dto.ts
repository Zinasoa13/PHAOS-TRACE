import { IsNotEmpty, IsString, MinLength, IsOptional, IsEmail, ValidateIf } from 'class-validator';

export class LoginDto {
  /**
   * Adresse email de l'utilisateur (optionnel si nom d'utilisateur fourni)
   */
  @ValidateIf((o) => !o.username || o.email !== undefined)
  @IsEmail({}, { message: 'Adresse email invalide.' })
  @IsNotEmpty({ message: "L'adresse email ou le nom d'utilisateur est obligatoire." })
  email?: string;

  /**
   * Nom d'utilisateur (optionnel si email fourni)
   */
  @ValidateIf((o) => !o.email || o.username !== undefined)
  @IsString({ message: "Le nom d'utilisateur doit être une chaîne de caractères." })
  @IsNotEmpty({ message: "Le nom d'utilisateur est obligatoire." })
  username?: string;

  /**
   * Mot de passe du compte
   */
  @ValidateIf((o) => !o.mot_de_passe || o.password !== undefined)
  @IsString({ message: 'Le mot de passe doit être une chaîne de caractères.' })
  @IsNotEmpty({ message: 'Le mot de passe est obligatoire.' })
  @MinLength(6, { message: 'Le mot de passe doit comporter au moins 6 caractères.' })
  password?: string;

  /**
   * Alias français pour le mot de passe
   */
  @ValidateIf((o) => !o.password || o.mot_de_passe !== undefined)
  @IsString({ message: 'Le mot de passe doit être une chaîne de caractères.' })
  @IsNotEmpty({ message: 'Le mot de passe est obligatoire.' })
  @MinLength(6, { message: 'Le mot de passe doit comporter au moins 6 caractères.' })
  mot_de_passe?: string;
}
