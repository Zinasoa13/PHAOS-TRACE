import { User } from '../entities/user.entity';

export function serialiserUtilisateur(user: User) {
  return {
    id: user.id,
    nom_utilisateur: user.username,
    email: user.email,
    prenom: user.firstName,
    prenoms: user.firstName,
    nom: user.lastName,
    telephone: user.telephone ?? user.phoneNumber ?? null,
    adresse: user.address ?? null,
    sous_role: user.subRole ?? null,
    dolibarr_tiers_id: user.dolibarrTiersId ?? null,
    est_actif: user.isActive,
    est_suspendu: user.isSuspended,
    type_agent: user.agentType ?? null,
    id_role: user.roleId,
    id_organisation: user.organizationId ?? null,
    date_creation: user.createdAt,
    date_mise_a_jour: user.updatedAt,
    role: user.role
      ? {
          id: user.role.id,
          nom: user.role.name,
          libelle: user.role.label,
        }
      : null,
    organisation: user.organization
      ? {
          id: user.organization.id,
          nom: user.organization.name,
          code: user.organization.code,
          type: user.organization.type,
        }
      : null,
    projet_ids: user.projet_ids,
    regions: user.regions,
    statut_validation: user.statut_validation,
    valide_par: user.valide_par,
    date_validation: user.date_validation,
    motif_rejet: user.motif_rejet,
  };
}
