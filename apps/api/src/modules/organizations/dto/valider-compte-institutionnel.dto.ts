import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { StatutValidationCompte } from '../../../common/enums';

/**
 * Décision finale du Superadmin sur un compte Ministère ou Bailleur.
 *
 * Le statut est conservé dans le champ jsonb `metadata` du profil
 * (`ministry_profiles` / `donor_profiles`) : aucun changement de schéma n'est
 * nécessaire.
 */
export class ValiderCompteInstitutionnelDto {
  @IsEnum(StatutValidationCompte, {
    message:
      'Statut de validation invalide (EN_ATTENTE, VALIDE ou REJETE attendu).',
  })
  statut!: StatutValidationCompte;

  /** Motif obligatoire en pratique lorsqu'un compte est rejeté. */
  @IsString()
  @IsOptional()
  @MaxLength(500)
  motif?: string;
}
