import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Produit, StatutStock } from '../products/entities/produit.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { OrganizationType } from '../../common/enums';
import { DolibarrService } from '../dolibarr/dolibarr/dolibarr.service';
import { User } from '../identity/users/entities/user.entity';

@Injectable()
export class StockService {
  constructor(
    @InjectRepository(Produit)
    private readonly produitsRepository: Repository<Produit>,
    @InjectRepository(Organization)
    private readonly organizationsRepository: Repository<Organization>,
    @Optional()
    private readonly dolibarrService?: DolibarrService,
  ) {}

  async obtenirStockEntreprise(user: User, organizationIdParam?: string) {
    const role = typeof user.role === 'string' ? user.role : user.role?.name;
    const estSuperAdmin = String(role) === 'SUPER_ADMIN' || String(role) === 'SUPERADMIN';

    const entrepriseCible = estSuperAdmin
      ? organizationIdParam
      : user.organizationId;

    if (!estSuperAdmin && !entrepriseCible) {
      throw new ForbiddenException(
        'Aucune entreprise n’est associée à votre compte pour consulter le stock.',
      );
    }

    if (estSuperAdmin && organizationIdParam) {
      const organisation = await this.organizationsRepository.findOne({
        where: { id: organizationIdParam, type: OrganizationType.COMPANY },
      });
      if (!organisation) {
        throw new NotFoundException(
          `Entreprise introuvable : ${organizationIdParam}.`,
        );
      }
    }

    const qb = this.produitsRepository
      .createQueryBuilder('produit')
      .leftJoinAndSelect('produit.lotProduit', 'lotProduit')
      .orderBy('produit.date_creation', 'DESC');

    if (entrepriseCible) {
      qb.andWhere('lotProduit.id_entreprise_ref = :entrepriseId', {
        entrepriseId: entrepriseCible,
      });
    }

    const produits = await qb.getMany();
    const orgs = await this.organizationsRepository.find();
    const orgsMap = new Map(orgs.map((o) => [o.id, o]));

    const lotsMap = new Map<
      string,
      {
        numero_lot: string;
        modele: string;
        entreprise_id: string | null;
        entreprise_nom: string | null;
        nombre_produits: number;
        total_unites: number;
        stock_dolibarr: number;
        source_stock: 'dolibarr' | 'local';
      }
    >();

    let hasDolibarr = false;
    let hasLocal = false;
    const erreurs_dolibarr: string[] = [];

    for (const p of produits) {
      const actifEnStock =
        p.statut_stock !== StatutStock.DISTRIBUE &&
        p.statut_stock !== StatutStock.REFORME;
      const unitesProduit = actifEnStock ? (p.unites ?? 1) : 0;

      let stockDolibarr: number | null = null;
      if (this.dolibarrService && p.id_produit_dolibarr && actifEnStock) {
        try {
          stockDolibarr = await this.dolibarrService.recupererStockProduit(
            p.id_produit_dolibarr,
            true,
          );
        } catch {
          erreurs_dolibarr.push(
            `Stock Dolibarr indisponible pour le produit ${p.numero_serie}; estimation locale utilisée.`,
          );
        }
      }

      if (stockDolibarr !== null) hasDolibarr = true;
      else hasLocal = true;

      const numeroLot = p.lotProduit?.code_lot || p.reference_lot || 'SANS-LOT';
      const entId = p.lotProduit?.id_entreprise_ref ?? null;
      const entNom = entId ? (orgsMap.get(entId)?.name ?? p.entreprise ?? null) : (p.entreprise ?? null);
      const cleLot = `${entId ?? 'sans-entreprise'}:${numeroLot}`;

      const courant = lotsMap.get(cleLot) ?? {
        numero_lot: numeroLot,
        modele: p.modele,
        entreprise_id: entId,
        entreprise_nom: entNom,
        nombre_produits: 0,
        total_unites: 0,
        stock_dolibarr: 0,
        source_stock: stockDolibarr !== null ? ('dolibarr' as const) : ('local' as const),
      };

      courant.nombre_produits += 1;
      courant.total_unites += unitesProduit;
      courant.stock_dolibarr += stockDolibarr !== null ? stockDolibarr : unitesProduit;
      if (stockDolibarr !== null) courant.source_stock = 'dolibarr';

      lotsMap.set(cleLot, courant);
    }

    const lots = Array.from(lotsMap.values());
    const total_stock = lots.reduce((acc, l) => acc + l.stock_dolibarr, 0);

    return {
      total_stock,
      total_produits: produits.length,
      source: hasDolibarr && hasLocal ? 'mixte' : hasDolibarr ? 'dolibarr' : 'local',
      erreurs_dolibarr,
      lots,
    };
  }
}
