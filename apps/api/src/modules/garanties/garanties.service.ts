import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { OnEvent } from '@nestjs/event-emitter';
import {
  calculerPourcentageGarantie,
  DUREE_GARANTIE_MS,
  Garantie,
  StatutGarantie,
} from './entities/garantie.entity';
import { Produit, StatutStock } from '../products/entities/produit.entity';
import { Rebut } from '../sav/entities/rebut.entity';
import { Retour } from '../sav/entities/retour.entity';
import { VenteProduit } from '../ventes/entities/vente-produit.entity';
import { Distribution } from '../distributions/entities/distribution.entity/distribution.entity';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../../common/enums';

@Injectable()
export class GarantiesService {
  private readonly logger = new Logger(GarantiesService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Garantie)
    private readonly garantieRepository: Repository<Garantie>,
    private readonly auditService: AuditService,
  ) {}

  private rafraichirEtatGarantie(garantie: Garantie): Garantie {
    const pourcentage = calculerPourcentageGarantie(
      garantie.date_activation,
      garantie.date_expiration,
    );
    garantie.pourcentage_restant = pourcentage;
    garantie.statut =
      pourcentage > 0 ? StatutGarantie.ACTIF : StatutGarantie.EXPIREE;
    return garantie;
  }

  async listerGaranties(): Promise<Garantie[]> {
    const garanties = await this.garantieRepository.find({
      relations: { produit: true, beneficiaire: true, utilisateur: true },
      order: { date_activation: 'DESC' },
    });
    // Les produits rebutés ou retournés n'ont plus de suivi de garantie.
    const motifs = await this.motifsSansGarantie(
      garanties.map((g) => g.produit_id),
    );
    return garanties
      .filter((g) => !motifs.has(g.produit_id))
      .map((g) => this.rafraichirEtatGarantie(g));
  }

  /**
   * Produit identifié par son numéro de série (ou la valeur de son code QR) et
   * sa garantie éventuelle. `garantie` vaut null si aucune garantie n'a encore
   * été activée (produit pas encore vendu / distribué).
   */
  async obtenirParNumeroSerie(numero: string): Promise<{
    produit: {
      id: string;
      numero_serie: string;
      modele: string | null;
      statut_stock: string | null;
    };
    garantie: Garantie | null;
    rebute: boolean;
    retourne: boolean;
  }> {
    const valeur = numero.trim();
    const produit = await this.dataSource
      .getRepository(Produit)
      .createQueryBuilder('produit')
      .where('produit.numero_serie = :valeur', { valeur })
      .orWhere(
        'produit.id IN (SELECT cq.produit_id FROM codes_qr cq WHERE cq.code = :valeur)',
        { valeur },
      )
      .getOne();
    if (!produit) {
      throw new NotFoundException(
        `Aucun produit trouvé pour le numéro de série "${valeur}".`,
      );
    }
    // Rebut ou retour : plus de suivi de garantie, jusqu'à une nouvelle
    // distribution ou vente (qui réactive la garantie).
    const motifSansGarantie = await this.motifSansGarantie(produit.id);
    const garantie = motifSansGarantie
      ? null
      : await this.garantieRepository.findOne({
          where: { produit_id: produit.id },
          relations: { beneficiaire: true },
        });
    return {
      rebute: motifSansGarantie === 'rebut',
      retourne: motifSansGarantie === 'retour',
      produit: {
        id: produit.id,
        numero_serie: produit.numero_serie,
        modele: produit.modele ?? null,
        statut_stock: produit.statut_stock ?? null,
      },
      garantie: garantie ? this.rafraichirEtatGarantie(garantie) : null,
    };
  }

  /**
   * 'rebut' ou 'retour' si le dernier mouvement du produit est un rebut ou un
   * retour SAV (pas de garantie), sinon null (garantie applicable).
   */
  private async motifSansGarantie(
    produitId: string,
  ): Promise<'rebut' | 'retour' | null> {
    const motifs = await this.motifsSansGarantie([produitId]);
    return motifs.get(produitId) ?? null;
  }

  /** Version groupée : motif par produit (les produits sous garantie sont absents). */
  private async motifsSansGarantie(
    produitIds: string[],
  ): Promise<Map<string, 'rebut' | 'retour'>> {
    const resultat = new Map<string, 'rebut' | 'retour'>();
    if (produitIds.length === 0) return resultat;

    const derniers = async (
      entity: new () => object,
      alias: string,
      champDate: string,
      avecVente = false,
    ): Promise<Map<string, number>> => {
      const qb = this.dataSource
        .getRepository(entity)
        .createQueryBuilder(alias)
        .where(`${alias}.produit_id IN (:...produitIds)`, { produitIds });
      if (avecVente) qb.innerJoin(`${alias}.vente`, 'v');
      const lignes = await qb
        .select(`${alias}.produit_id`, 'produit_id')
        .addSelect(`MAX(${champDate})`, 'max')
        .groupBy(`${alias}.produit_id`)
        .getRawMany<{ produit_id: string; max: Date | null }>();
      return new Map(
        lignes.map((l) => [
          l.produit_id,
          l.max ? new Date(l.max).getTime() : 0,
        ]),
      );
    };
    const [rebuts, retours, ventes, distributions] = await Promise.all([
      derniers(Rebut, 'r', 'r.date_rebut'),
      derniers(Retour, 'r', 'r.date_retour'),
      derniers(VenteProduit, 'vp', 'v.date_vente', true),
      derniers(Distribution, 'd', 'd.date_distribution'),
    ]);

    for (const id of produitIds) {
      if ((rebuts.get(id) ?? 0) > 0) {
        resultat.set(id, 'rebut'); // le rebut bloque définitivement le produit
        continue;
      }
      const retour = retours.get(id) ?? 0;
      if (
        retour > 0 &&
        retour >= Math.max(ventes.get(id) ?? 0, distributions.get(id) ?? 0)
      ) {
        resultat.set(id, 'retour');
      }
    }
    return resultat;
  }

  async obtenirParProduit(produitId: string): Promise<Garantie> {
    const garantie = await this.garantieRepository.findOne({
      where: { produit_id: produitId },
      relations: { produit: true, beneficiaire: true, utilisateur: true },
    });
    if (!garantie) {
      throw new NotFoundException(
        `Aucune garantie trouvée pour le produit "${produitId}".`,
      );
    }
    const motif = await this.motifSansGarantie(produitId);
    if (motif) {
      throw new NotFoundException(
        motif === 'rebut'
          ? 'Produit mis au rebut : plus de suivi de garantie.'
          : 'Produit retourné : garantie effacée jusqu’à sa prochaine distribution ou vente.',
      );
    }
    return this.rafraichirEtatGarantie(garantie);
  }

  async activerGarantiePourProduit(params: {
    produitId: string;
    dateActivation?: Date;
    beneficiaireId?: string | null;
    utilisateurId?: string | null;
  }): Promise<Garantie | null> {
    const dateActivation = params.dateActivation
      ? new Date(params.dateActivation)
      : new Date();
    const dateExpiration = new Date(
      dateActivation.getTime() + DUREE_GARANTIE_MS,
    );

    const garantie = await this.dataSource.transaction(async (manager) => {
      const garRepo = manager.getRepository(Garantie);
      const prodRepo = manager.getRepository(Produit);

      const produit = await prodRepo.findOne({
        where: { id: params.produitId },
      });
      if (!produit) return null;

      let existing = await garRepo.findOne({
        where: { produit_id: produit.id },
      });

      const pourcentage = calculerPourcentageGarantie(
        dateActivation,
        dateExpiration,
      );
      const statut =
        pourcentage > 0 ? StatutGarantie.ACTIF : StatutGarantie.EXPIREE;

      if (existing) {
        existing.date_activation = dateActivation;
        existing.date_expiration = dateExpiration;
        existing.statut = statut;
        existing.pourcentage_restant = pourcentage;
        if (params.beneficiaireId !== undefined) {
          existing.beneficiaire_id = params.beneficiaireId;
        }
        if (params.utilisateurId !== undefined) {
          existing.utilisateur_id = params.utilisateurId;
        }
        existing = await garRepo.save(existing);
      } else {
        existing = await garRepo.save(
          garRepo.create({
            produit_id: produit.id,
            beneficiaire_id: params.beneficiaireId ?? null,
            utilisateur_id: params.utilisateurId ?? null,
            date_activation: dateActivation,
            date_expiration: dateExpiration,
            statut,
            pourcentage_restant: pourcentage,
          }),
        );
      }

      if (statut === StatutGarantie.ACTIF) {
        produit.statut_stock = StatutStock.SOUS_GARANTIE;
        await prodRepo.save(produit);
      }

      return existing;
    });

    if (garantie) {
      await this.auditService.log({
        userId: params.utilisateurId ?? undefined,
        action: AuditAction.USER_UPDATE,
        entity: 'Garantie',
        entityId: garantie.id,
        details: {
          produit_id: garantie.produit_id,
          date_activation: garantie.date_activation,
          date_expiration: garantie.date_expiration,
          statut: garantie.statut,
        },
      });
      this.logger.log(
        `[GARANTIE ACTIVÉE] Produit ${garantie.produit_id} sous garantie jusqu'au ${garantie.date_expiration.toISOString()}`,
      );
    }

    return garantie;
  }

  @OnEvent('vente.validee')
  async handleVenteValidee(payload: {
    venteId: string;
    vendeurAgentId?: string;
    menageId?: string | null;
    produitIds?: string[];
    dateVente?: Date;
  }): Promise<void> {
    for (const produitId of payload.produitIds ?? []) {
      try {
        await this.activerGarantiePourProduit({
          produitId,
          dateActivation: payload.dateVente,
          beneficiaireId: payload.menageId ?? null,
          utilisateurId: payload.vendeurAgentId ?? null,
        });
      } catch (err: unknown) {
        this.logger.error(
          `Échec activation garantie pour vente ${payload.venteId} / produit ${produitId}`,
          err instanceof Error ? err.stack : undefined,
        );
      }
    }
  }

  @OnEvent('distribution.confirmed')
  async handleDistributionEnregistree(payload: {
    distribution_id?: string;
    produit_id?: string;
    acteur_id?: string;
    beneficiaire_id?: string | null;
    date_distribution?: Date;
  }): Promise<void> {
    if (!payload.produit_id) return;
    try {
      await this.activerGarantiePourProduit({
        produitId: payload.produit_id,
        dateActivation: payload.date_distribution,
        beneficiaireId: payload.beneficiaire_id ?? null,
        utilisateurId: payload.acteur_id ?? null,
      });
    } catch (err: unknown) {
      this.logger.error(
        `Échec activation garantie pour distribution ${payload.distribution_id ?? ''} / produit ${payload.produit_id}`,
        err instanceof Error ? err.stack : undefined,
      );
    }
  }
}
