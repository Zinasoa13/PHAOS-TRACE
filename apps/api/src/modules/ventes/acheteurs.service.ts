import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { RoleName } from '../../common/enums';
import { User } from '../identity/users/entities/user.entity';
import { TypeVente, Vente } from './entities/vente.entity';

export interface AcheteurVenteItem {
  id: string;
  type_vente: TypeVente.VENTE_REVENDEUR | TypeVente.VENTE_MENAGE_REVENDEUR;
  date_vente: Date;
  region: string | null;
  acheteur: {
    id: string | null;
    type: 'REVENDEUR' | 'CLIENT';
    nom_complet: string | null;
    raison_sociale: string | null;
    telephone: string | null;
    contact: string | null;
    adresse: string | null;
    point_vente: string | null;
    identifiant: string | null;
    cin: string | null;
    organisation: string | null;
    region: string | null;
    latitude: number | null;
    longitude: number | null;
  };
  revendeur_vendeur: {
    id: string | null;
    nom_complet: string | null;
    telephone: string | null;
    adresse: string | null;
    identifiant: string | null;
  } | null;
  produits: Array<{
    id: string;
    numero_serie: string | null;
    modele: string | null;
  }>;
}

@Injectable()
export class AcheteursService {
  constructor(
    @InjectRepository(Vente)
    private readonly venteRepository: Repository<Vente>,
  ) {}

  async lister(user: User): Promise<AcheteurVenteItem[]> {
    const role =
      typeof user.role === 'string' ? user.role : user.role?.name ?? '';
    const roleNormalise = role.toUpperCase();
    const entrepriseId = user.organizationId;

    if (
      roleNormalise !== RoleName.SUPERADMIN &&
      roleNormalise !== RoleName.RESPONSABLE_ENTREPRISE
    ) {
      throw new ForbiddenException(
        'Ce rôle ne peut pas consulter la liste des acheteurs.',
      );
    }
    if (
      roleNormalise === RoleName.RESPONSABLE_ENTREPRISE &&
      !entrepriseId
    ) {
      throw new ForbiddenException(
        'Aucune entreprise n’est associée à ce compte.',
      );
    }

    const query = this.venteRepository
      .createQueryBuilder('vente')
      .leftJoinAndSelect('vente.revendeurCree', 'revendeurCree')
      .leftJoinAndSelect('revendeurCree.organization', 'revendeurOrganisation')
      .leftJoinAndSelect('vente.vendeurAgent', 'vendeurAgent')
      .leftJoinAndSelect('vente.produits', 'venteProduit')
      .leftJoinAndSelect('venteProduit.produit', 'produit')
      .where('vente.type_vente IN (:...typesVente)', {
        typesVente: [
          TypeVente.VENTE_REVENDEUR,
          TypeVente.VENTE_MENAGE_REVENDEUR,
        ],
      });

    if (roleNormalise === RoleName.RESPONSABLE_ENTREPRISE) {
      query.andWhere(
        new Brackets((scope) => {
          scope
            .where(
              '(vente.type_vente = :venteRevendeur AND vendeurAgent.organizationId = :entrepriseId)',
              {
                venteRevendeur: TypeVente.VENTE_REVENDEUR,
                entrepriseId,
              },
            )
            .orWhere(
              '(vente.type_vente = :venteFinaleRevendeur AND EXISTS (SELECT 1 FROM ventes vente_initiale INNER JOIN users agent_initial ON agent_initial.id = vente_initiale.vendeur_agent_id WHERE vente_initiale.revendeur_cree_id = vente.vendeur_agent_id AND vente_initiale.type_vente = :venteRevendeur AND agent_initial."organizationId" = :entrepriseId))',
              {
                venteFinaleRevendeur: TypeVente.VENTE_MENAGE_REVENDEUR,
                venteRevendeur: TypeVente.VENTE_REVENDEUR,
                entrepriseId,
              },
            );
        }),
      );
    }

    const ventes = await query
      .orderBy('vente.date_vente', 'DESC')
      .addOrderBy('vente.date_creation', 'DESC')
      .getMany();

    return ventes.map((vente) => {
      const estVenteRevendeur =
        vente.type_vente === TypeVente.VENTE_REVENDEUR;
      const revendeur = estVenteRevendeur
        ? vente.revendeurCree
        : vente.vendeurAgent;

      return {
        id: vente.id,
        type_vente: estVenteRevendeur
          ? TypeVente.VENTE_REVENDEUR
          : TypeVente.VENTE_MENAGE_REVENDEUR,
        date_vente: vente.date_vente,
        region: vente.region ?? null,
        acheteur: estVenteRevendeur
          ? {
              id: revendeur?.id ?? vente.revendeur_cree_id ?? null,
              type: 'REVENDEUR' as const,
              nom_complet:
                vente.nom_acheteur ||
                (revendeur
                  ? `${revendeur.firstName} ${revendeur.lastName}`.trim()
                  : null),
              raison_sociale:
                revendeur?.organization?.name ?? vente.nom_acheteur ?? null,
              telephone:
                vente.telephone_acheteur ||
                revendeur?.phoneNumber ||
                revendeur?.telephone ||
                null,
              contact:
                revendeur?.phoneNumber ||
                revendeur?.telephone ||
                vente.telephone_acheteur ||
                null,
              adresse:
                vente.adresse_village_fokontany ||
                revendeur?.address ||
                null,
              point_vente: vente.adresse_village_fokontany || null,
              identifiant:
                revendeur?.username ??
                revendeur?.id ??
                vente.revendeur_cree_id ??
                null,
              cin: null,
              organisation: revendeur?.organization?.name ?? null,
              region: vente.region ?? null,
              latitude: vente.latitude ?? null,
              longitude: vente.longitude ?? null,
            }
          : {
              id: null,
              type: 'CLIENT' as const,
              nom_complet: vente.nom_acheteur || null,
              raison_sociale: null,
              telephone: vente.telephone_acheteur || null,
              contact: vente.telephone_acheteur || null,
              adresse: vente.adresse_village_fokontany || null,
              point_vente: null,
              identifiant: null,
              cin: null,
              organisation: null,
              region: vente.region ?? null,
              latitude: vente.latitude ?? null,
              longitude: vente.longitude ?? null,
            },
        revendeur_vendeur: estVenteRevendeur
          ? null
          : {
              id: revendeur?.id ?? vente.vendeur_agent_id ?? null,
              nom_complet: revendeur
                ? `${revendeur.firstName} ${revendeur.lastName}`.trim()
                : null,
              telephone:
                revendeur?.phoneNumber ?? revendeur?.telephone ?? null,
              adresse: revendeur?.address ?? null,
              identifiant:
                revendeur?.username ?? revendeur?.id ?? vente.vendeur_agent_id,
            },
        produits: (vente.produits ?? []).map((ligne) => ({
          id: ligne.produit_id,
          numero_serie:
            ligne.numero_serie ?? ligne.produit?.numero_serie ?? null,
          modele: ligne.produit?.modele ?? null,
        })),
      };
    });
  }
}
