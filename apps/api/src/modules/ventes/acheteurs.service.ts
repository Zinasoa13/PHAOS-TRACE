import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { RoleName } from '../../common/enums';
import { User } from '../identity/users/entities/user.entity';
import { TypeVente, Vente } from './entities/vente.entity';

export interface AcheteurVenteItem {
  id: string;
  type_vente: TypeVente.VENTE_MENAGE_REVENDEUR;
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

    // Acheteurs = clients finaux enregistrés lors d'une vente finale par
    // revendeur. Les revendeurs eux-mêmes ont leur propre page.
    const query = this.venteRepository
      .createQueryBuilder('vente')
      .leftJoinAndSelect('vente.vendeurAgent', 'vendeurAgent')
      .leftJoinAndSelect('vente.produits', 'venteProduit')
      .leftJoinAndSelect('venteProduit.produit', 'produit')
      .where('vente.type_vente = :venteFinaleRevendeur', {
        venteFinaleRevendeur: TypeVente.VENTE_MENAGE_REVENDEUR,
      });

    if (roleNormalise === RoleName.RESPONSABLE_ENTREPRISE) {
      // Produit de l'entreprise : par son lot OU par un entrepôt rattaché.
      const produitDeLEntreprise = (alias: string) =>
        `(EXISTS (SELECT 1 FROM lots_produit lp_${alias} WHERE lp_${alias}.id = ${alias}.lot_produit_id AND lp_${alias}.id_entreprise_ref = :entrepriseId) OR EXISTS (SELECT 1 FROM entrepots_organizations eo_${alias} WHERE eo_${alias}.entrepot_id = ${alias}.entrepot_id AND eo_${alias}.organization_id = :entrepriseId))`;
      query.andWhere(
        new Brackets((scope) => {
          scope
            // Produits liés à la vente.
            .where(
              `EXISTS (SELECT 1 FROM vente_produits vp_ent INNER JOIN produits prod_ent ON prod_ent.id = vp_ent.produit_id WHERE vp_ent.vente_id = vente.id AND ${produitDeLEntreprise('prod_ent')})`,
              { entrepriseId },
            )
            // Produit retrouvé par le QR foyer saisi (ventes sans ligne produit).
            .orWhere(
              `(vente.qr_code_foyer IS NOT NULL AND EXISTS (SELECT 1 FROM produits prod_qr LEFT JOIN codes_qr cq_qr ON cq_qr.produit_id = prod_qr.id WHERE (prod_qr.numero_serie = TRIM(vente.qr_code_foyer) OR cq_qr.code = TRIM(vente.qr_code_foyer)) AND ${produitDeLEntreprise('prod_qr')}))`,
              { entrepriseId },
            )
            // Revendeur approvisionné par un agent de l'entreprise.
            .orWhere(
              'EXISTS (SELECT 1 FROM ventes vente_initiale INNER JOIN users agent_initial ON agent_initial.id = vente_initiale.vendeur_agent_id WHERE vente_initiale.revendeur_cree_id = vente.vendeur_agent_id AND vente_initiale.type_vente = :venteRevendeur AND agent_initial."organizationId" = :entrepriseId)',
              { venteRevendeur: TypeVente.VENTE_REVENDEUR, entrepriseId },
            );
        }),
      );
    }

    const ventes = await query
      .orderBy('vente.date_vente', 'DESC')
      .addOrderBy('vente.date_creation', 'DESC')
      .getMany();

    // Ventes sans ligne produit : produit retrouvé par le QR foyer saisi.
    const qrSansProduit = Array.from(
      new Set(
        ventes
          .filter((vente) => !vente.produits?.length && vente.qr_code_foyer?.trim())
          .map((vente) => vente.qr_code_foyer!.trim()),
      ),
    );
    const produitsParQr = new Map<string, { id: string; numero_serie: string; modele: string | null }>();
    if (qrSansProduit.length > 0) {
      const lignes: Array<{ qr: string; id: string; numero_serie: string; modele: string | null }> =
        await this.venteRepository.manager.query(
          `SELECT DISTINCT ON (q.qr) q.qr, p.id, p.numero_serie, p.modele
             FROM UNNEST($1::text[]) AS q(qr)
             INNER JOIN produits p ON p.numero_serie = q.qr
                OR p.id IN (SELECT cq.produit_id FROM codes_qr cq WHERE cq.code = q.qr)`,
          [qrSansProduit],
        );
      for (const ligne of lignes) produitsParQr.set(ligne.qr, ligne);
    }

    return ventes.map((vente) => {
      const revendeur = vente.vendeurAgent;
      const produitQr = vente.qr_code_foyer
        ? produitsParQr.get(vente.qr_code_foyer.trim())
        : undefined;

      return {
        id: vente.id,
        type_vente: TypeVente.VENTE_MENAGE_REVENDEUR,
        date_vente: vente.date_vente,
        region: vente.region ?? null,
        acheteur: {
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
        revendeur_vendeur: {
          id: revendeur?.id ?? vente.vendeur_agent_id ?? null,
          nom_complet: revendeur
            ? `${revendeur.firstName} ${revendeur.lastName}`.trim()
            : null,
          telephone: revendeur?.phoneNumber ?? revendeur?.telephone ?? null,
          adresse: revendeur?.address ?? null,
          identifiant:
            revendeur?.username ?? revendeur?.id ?? vente.vendeur_agent_id,
        },
        produits: vente.produits?.length
          ? vente.produits.map((ligne) => ({
              id: ligne.produit_id,
              numero_serie:
                ligne.numero_serie ?? ligne.produit?.numero_serie ?? null,
              modele: ligne.produit?.modele ?? null,
            }))
          : produitQr
            ? [produitQr]
            : [],
      };
    });
  }
}
