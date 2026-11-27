import { ForbiddenException } from '@nestjs/common';
import { RoleName } from '../../common/enums';

export interface UtilisateurAccesProduit {
  role?: { name?: string } | string;
  organizationId?: string | null;
  entrepriseId?: string | null;
}

export function verifierAccesProduit(
  utilisateur: UtilisateurAccesProduit,
  entrepriseProduit?: string | null,
): void {
  const role = typeof utilisateur.role === 'string'
    ? utilisateur.role
    : utilisateur.role?.name;
  if (role === RoleName.SUPER_ADMIN || role === 'SUPERADMIN') return;

  const entrepriseUtilisateur = utilisateur.organizationId || utilisateur.entrepriseId;
  if (!entrepriseUtilisateur || !entrepriseProduit || entrepriseUtilisateur !== entrepriseProduit) {
    throw new ForbiddenException(
      'Accès refusé : produit rattaché à une autre organisation',
    );
  }
}
