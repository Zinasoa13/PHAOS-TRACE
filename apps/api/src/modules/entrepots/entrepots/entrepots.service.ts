import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import {
  ENTREPOT_DEFAUT_ID,
  Entrepot,
} from '../entities/entrepot.entity';
import { Produit, StatutStock } from '../../products/entities/produit.entity';
import { Organization } from '../../organizations/entities/organization.entity';
import { OrganizationType } from '../../../common/enums';
import { CreateEntrepotDto } from '../dto/create-entrepot.dto';
import { DolibarrService } from '../../dolibarr/dolibarr/dolibarr.service';
import { User } from '../../identity/users/entities/user.entity';

export interface StockEntrepotResumeDto {
  entrepotId: string | null;
  entrepotNom: string;
  unitesEnTransit: number;
  unitesEnStock: number;
  unitesReservees: number;
}

export interface ResumeStockTransitDto {
  totalUnitesEnTransit: number;
  parEntrepot: StockEntrepotResumeDto[];
}

@Injectable()
export class EntrepotsService {
  private readonly logger = new Logger(EntrepotsService.name);

  constructor(
    @InjectRepository(Entrepot)
    private readonly entrepotRepository: Repository<Entrepot>,
    @InjectRepository(Produit)
    private readonly produitRepository: Repository<Produit>,
    private readonly dataSource: DataSource,
    private readonly dolibarrService: DolibarrService,
  ) {}

  async lister(user: User): Promise<Entrepot[]> {
    const role = typeof user.role === 'string' ? user.role : user.role?.name;
    const estSuperAdmin =
      String(role) === 'SUPER_ADMIN' || String(role) === 'SUPERADMIN';

    if (estSuperAdmin) {
      return this.entrepotRepository.find({
        relations: { organizations: true },
        order: { is_default: 'DESC', nom: 'ASC' },
      });
    }

    if (!user.organizationId) {
      throw new ForbiddenException(
        'Aucune entreprise n’est associée à votre compte pour consulter les entrepôts.',
      );
    }

    return this.entrepotRepository
      .createQueryBuilder('entrepot')
      .leftJoinAndSelect('entrepot.organizations', 'organization')
      .where('organization.id = :organizationId', {
        organizationId: user.organizationId,
      })
      .orderBy('entrepot.is_default', 'DESC')
      .addOrderBy('entrepot.nom', 'ASC')
      .getMany();
  }

  async listerLotsDisponibles(user: User): Promise<
    Array<{ numero_lot: string; nombre_produits: number; unites: number }>
  > {
    const role = typeof user.role === 'string' ? user.role : user.role?.name;
    const estSuperAdmin =
      String(role) === 'SUPER_ADMIN' || String(role) === 'SUPERADMIN';
    if (!estSuperAdmin && !user.organizationId) {
      throw new ForbiddenException(
        'Aucune entreprise n’est associée à votre compte pour consulter les lots.',
      );
    }

    const lotQuery = this.produitRepository
      .createQueryBuilder('produit')
      .leftJoin('produit.lotProduit', 'lotProduit')
      .select('produit.reference_lot', 'numero_lot')
      .addSelect('COUNT(produit.id)', 'nombre_produits')
      .addSelect('COALESCE(SUM(produit.unites), 0)', 'unites')
      .where('produit.entrepot_id = :entrepotId', {
        entrepotId: ENTREPOT_DEFAUT_ID,
      })
      .andWhere('produit.statut_stock = :statut', {
        statut: StatutStock.EN_STOCK,
      })
      .andWhere('produit.en_litige_transfert = false')
      .andWhere('produit.reference_lot IS NOT NULL');

    if (!estSuperAdmin) {
      lotQuery.andWhere('lotProduit.id_entreprise_ref = :organizationId', {
        organizationId: user.organizationId,
      });
    }

    const lots = await lotQuery
      .groupBy('produit.reference_lot')
      .orderBy('produit.reference_lot', 'ASC')
      .getRawMany<{
        numero_lot: string;
        nombre_produits: string | number;
        unites: string | number;
      }>();

    return lots.map((lot) => ({
      numero_lot: lot.numero_lot,
      nombre_produits: Number(lot.nombre_produits),
      unites: Number(lot.unites),
    }));
  }

  async creer(dto: CreateEntrepotDto): Promise<Entrepot> {
    const nom = dto.nom.trim();
    const lotsDemandes = [...new Set((dto.lots ?? []).map((lot) => lot.trim()))];
    const code = dto.code?.trim() || `WH-${randomUUID().slice(0, 8).toUpperCase()}`;
    if (
      !nom ||
      !code ||
      code.length > 20 ||
      !/^[A-Za-z0-9_-]+$/.test(code) ||
      !dto.entrepriseIds?.length
    ) {
      throw new BadRequestException(
        'Le nom et une entreprise sont obligatoires; le code doit contenir au plus 20 caractères alphanumériques, tirets ou underscores.',
      );
    }
    if (dto.lots?.some((lot) => !lot.trim())) {
      throw new BadRequestException(
        'Les références des lots sélectionnés ne peuvent pas être vides.',
      );
    }

    const movementsEffectues: Array<{
      productId: number;
      warehouseId: number;
      qty: number;
      movementcode: string;
      label: string;
    }> = [];
    let entrepotDolibarrId: string | undefined;
    let entrepotDolibarrCree = false;
    const id = randomUUID();

    try {
      return await this.dataSource.transaction(async (manager) => {
        const entrepotRepo = manager.getRepository(Entrepot);
        const produitRepo = manager.getRepository(Produit);
        const organisationRepo = manager.getRepository(Organization);
        const entrepotDefaut = await entrepotRepo.findOne({
          where: { id: ENTREPOT_DEFAUT_ID },
          lock: { mode: 'pessimistic_write' },
        });
        if (!entrepotDefaut) {
          throw new NotFoundException(
            'L’entrepôt par défaut est introuvable. Appliquez d’abord sa migration.',
          );
        }

        const organisations = await organisationRepo.find({
          where: {
            id: In([...new Set(dto.entrepriseIds)]),
            type: OrganizationType.COMPANY,
            isActive: true,
          },
        });
        if (organisations.length !== new Set(dto.entrepriseIds).size) {
          throw new BadRequestException(
            'Une ou plusieurs entreprises sélectionnées sont introuvables ou inactives.',
          );
        }

        const produits = lotsDemandes.length
          ? await produitRepo
              .createQueryBuilder('produit')
              .where('produit.reference_lot IN (:...lots)', {
                lots: lotsDemandes,
              })
              .andWhere('produit.entrepot_id = :entrepotId', {
                entrepotId: ENTREPOT_DEFAUT_ID,
              })
              .andWhere('produit.statut_stock = :statut', {
                statut: StatutStock.EN_STOCK,
              })
              .andWhere('produit.en_litige_transfert = false')
              .setLock('pessimistic_write')
              .getMany()
          : [];

        const lotsDisponibles = new Set(
          produits.map((produit) => produit.reference_lot).filter(Boolean),
        );
        const lotsIndisponibles = lotsDemandes.filter(
          (lot) => !lotsDisponibles.has(lot),
        );
        if (lotsIndisponibles.length) {
          throw new ConflictException(
            `Lots non disponibles dans l’entrepôt par défaut : ${lotsIndisponibles.join(', ')}.`,
          );
        }

        const quantiteTotale = produits.reduce((total, produit) => {
          const quantite = produit.unites ?? 1;
          if (!Number.isInteger(quantite) || quantite <= 0) {
            throw new ConflictException(
              `Quantité invalide pour le produit ${produit.numero_serie}.`,
            );
          }
          if (!/^[1-9]\d*$/.test(produit.id_produit_dolibarr ?? '')) {
            throw new ConflictException(
              `Le produit ${produit.numero_serie} n’a pas d’identifiant numérique Dolibarr.`,
            );
          }
          return total + quantite;
        }, 0);

        if ((entrepotDefaut.stock_disponible ?? 0) < quantiteTotale) {
          throw new ConflictException(
            'Le compteur de stock de l’entrepôt par défaut est insuffisant pour ces lots.',
          );
        }
        if (await entrepotRepo.findOne({ where: { code } })) {
          throw new ConflictException(`Le code d’entrepôt "${code}" existe déjà.`);
        }

        const dolibarrWarehouseSourceId =
          entrepotDefaut.dolibarr_warehouse_id ||
          process.env.DOLIBARR_WAREHOUSE_ID;
        if (!/^[1-9]\d*$/.test(dolibarrWarehouseSourceId ?? '')) {
          throw new BadGatewayException(
            'L’identifiant Dolibarr de l’entrepôt par défaut est manquant ou invalide.',
          );
        }

        let resultatEntrepot: { id: string; cree: boolean };
        try {
          resultatEntrepot =
            await this.dolibarrService.creerEntrepotDolibarr({
              ref: code,
              label: nom,
              description: dto.description?.trim() || undefined,
              statut: 1,
            });
        } catch (dolibarrError) {
          this.logger.error(
            `Échec création entrepôt "${code}" dans Dolibarr: ${
              dolibarrError instanceof Error
                ? dolibarrError.message
                : String(dolibarrError)
            }`,
          );
          throw new BadGatewayException(
            `Impossible de créer l’entrepôt "${nom}" dans Dolibarr.`,
          );
        }
        entrepotDolibarrId = resultatEntrepot.id;
        entrepotDolibarrCree = resultatEntrepot.cree;
        if (!/^[1-9]\d*$/.test(entrepotDolibarrId)) {
          throw new BadGatewayException(
            'Dolibarr a retourné un identifiant d’entrepôt invalide.',
          );
        }

        for (const [index, produit] of produits.entries()) {
          const productId = Number(produit.id_produit_dolibarr);
          const quantite = produit.unites ?? 1;
          const prefix = `PHAOS-${code.slice(0, 20)}-${index}`;
          const movements = [
            {
              productId,
              warehouseId: Number(dolibarrWarehouseSourceId),
              qty: -quantite,
              movementcode: `${prefix}-OUT`,
              label: `Transfert vers ${code} (${produit.numero_serie})`,
            },
            {
              productId,
              warehouseId: Number(entrepotDolibarrId),
              qty: quantite,
              movementcode: `${prefix}-IN`,
              label: `Transfert depuis ${ENTREPOT_DEFAUT_ID} (${produit.numero_serie})`,
            },
          ];
          for (const movement of movements) {
            try {
              await this.dolibarrService.enregistrerMouvementEntrepotDolibarr({
                product_id: movement.productId,
                warehouse_id: movement.warehouseId,
                qty: movement.qty,
                type: 2,
                movementcode: movement.movementcode,
                label: movement.label,
              });
            } catch (dolibarrError) {
              this.logger.error(
                `Échec mouvement ${movement.movementcode} dans Dolibarr: ${
                  dolibarrError instanceof Error
                    ? dolibarrError.message
                    : String(dolibarrError)
                }`,
              );
              throw new BadGatewayException(
                `Échec de synchronisation Dolibarr du mouvement ${movement.movementcode}.`,
              );
            }
            movementsEffectues.push(movement);
          }
        }

        const nouvelEntrepot = entrepotRepo.create({
          id,
          nom,
          code,
          libelle_lieu: dto.adresse?.trim() || nom,
          adresse: dto.adresse?.trim() || undefined,
          description: dto.description?.trim() || null,
          latitude: 0,
          longitude: 0,
          is_default: false,
          dolibarr_warehouse_id: entrepotDolibarrId,
          stock_disponible: quantiteTotale,
          unites_en_transit: 0,
          est_actif: true,
          organizations: organisations,
        });
        const savedEntrepot = await entrepotRepo.save(nouvelEntrepot);

        if (produits.length) {
          const result = await produitRepo.update(
            {
              id: In(produits.map((produit) => produit.id)),
              entrepot_id: ENTREPOT_DEFAUT_ID,
              statut_stock: StatutStock.EN_STOCK,
            },
            { entrepot_id: id },
          );
          if (result.affected !== produits.length) {
            throw new ConflictException(
              'Des produits ont changé d’entrepôt pendant l’opération. Aucun transfert local n’a été validé.',
            );
          }

          const decremented = await entrepotRepo.decrement(
            { id: ENTREPOT_DEFAUT_ID },
            'stock_disponible',
            quantiteTotale,
          );
          if (decremented.affected !== 1) {
            throw new ConflictException(
              'Impossible de décrémenter le stock de l’entrepôt par défaut.',
            );
          }
        }

        return savedEntrepot;
      });
    } catch (error) {
      const erreursCompensation: string[] = [];
      if (entrepotDolibarrId) {
        for (const [index, movement] of movementsEffectues.reverse().entries()) {
          try {
            await this.dolibarrService.enregistrerMouvementEntrepotDolibarr({
              product_id: movement.productId,
              warehouse_id: movement.warehouseId,
              qty: -movement.qty,
              type: 2,
              movementcode: `PHAOS-RB-${code}-${index}`,
              label: `Annulation du transfert ${code}`,
            });
          } catch (compensationError) {
            const message =
              compensationError instanceof Error
                ? compensationError.message
                : String(compensationError);
            erreursCompensation.push(message);
            this.logger.error(
              `Échec compensation du mouvement Dolibarr ${movement.movementcode}: ${message}`,
            );
          }
        }
        if (entrepotDolibarrCree) {
          try {
            await this.dolibarrService.supprimerEntrepotDolibarr(
              entrepotDolibarrId,
            );
          } catch (compensationError) {
            const message =
              compensationError instanceof Error
                ? compensationError.message
                : String(compensationError);
            erreursCompensation.push(message);
            this.logger.error(
              `Échec suppression de l’entrepôt Dolibarr ${entrepotDolibarrId}: ${message}`,
            );
          }
        }
      }

      if (erreursCompensation.length) {
        throw new BadGatewayException(
          `La création locale a échoué et la compensation Dolibarr est incomplète. Vérification manuelle requise pour l’entrepôt ${code}.`,
        );
      }
      if (error instanceof BadGatewayException) throw error;
      throw error;
    }
  }

  /**
   * Tâche 2.5 — Calcule et retourne le compteur d'unités en transit par entrepôt source
   * et sur le stock global PHAOS.
   */
  async obtenirCompteurUnitesEnTransit(): Promise<ResumeStockTransitDto> {
    const [entrepots, produits] = await Promise.all([
      this.entrepotRepository.find({ order: { nom: 'ASC' } }),
      this.produitRepository.find(),
    ]);

    const resumeParEntrepot = new Map<string, StockEntrepotResumeDto>();

    for (const ent of entrepots) {
      resumeParEntrepot.set(ent.id, {
        entrepotId: ent.id,
        entrepotNom: ent.nom,
        unitesEnTransit: 0,
        unitesEnStock: 0,
        unitesReservees: 0,
      });
    }

    const sansEntrepot: StockEntrepotResumeDto = {
      entrepotId: null,
      entrepotNom: 'Entrepôt non affecté',
      unitesEnTransit: 0,
      unitesEnStock: 0,
      unitesReservees: 0,
    };

    let totalUnitesEnTransit = 0;

    for (const p of produits) {
      const qte = Math.max(1, p.unites ?? 1);
      const transitProduit =
        p.statut_stock === StatutStock.EN_TRANSIT
          ? Math.max(p.unites_en_transit ?? 0, qte)
          : p.unites_en_transit ?? 0;

      totalUnitesEnTransit += transitProduit;

      const cible = p.entrepot_id
        ? resumeParEntrepot.get(p.entrepot_id) ?? sansEntrepot
        : sansEntrepot;

      cible.unitesEnTransit += transitProduit;

      if (p.statut_stock === StatutStock.EN_STOCK) {
        cible.unitesEnStock += qte;
      } else if (p.statut_stock === StatutStock.RESERVE) {
        cible.unitesReservees += qte;
      }
    }

    const parEntrepot = Array.from(resumeParEntrepot.values());
    if (
      sansEntrepot.unitesEnTransit > 0 ||
      sansEntrepot.unitesEnStock > 0 ||
      sansEntrepot.unitesReservees > 0
    ) {
      parEntrepot.push(sansEntrepot);
    }

    return {
      totalUnitesEnTransit,
      parEntrepot,
    };
  }
}