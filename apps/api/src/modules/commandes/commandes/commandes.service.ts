import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Commande } from '../entities/commande.entity';
import { CommandeProduit } from '../entities/commande-produit.entity';
import {
  CODE_STATUT_COMMANDE,
  StatutCommande,
} from '../enums/commande-expedition.enum';
import { Produit, StatutStock } from '../../products/entities/produit.entity';
import { CodeQR, StatutCodeQr } from '../../qr/entities/code-qr.entity';
import { DolibarrApiClient } from '../../dolibarr/infrastructure/dolibarr-api.client';

export interface DolibarrOrderSummaryDto {
  id: string;
  ref: string;
  bonCommandeRef: string;
  clientTiersId: string;
  clientNom: string;
  dateCommande: string;
  montantTotal?: number;
  devise?: string;
  statutLibelle?: string;
  nombreLignes?: number;
  unitesEnTransit?: number;
}

export interface ReservedProductSummaryDto {
  produitId: string;
  numeroSerie: string;
  modele: string;
  quantiteReservee: number;
  unitesEnTransit: number;
  statutStock: string;
  codeQr?: string | null;
  statutQr?: string | null;
}

export interface OrderSummaryDetailsDto extends DolibarrOrderSummaryDto {
  statutCommandePhaos?: StatutCommande;
  codeStatutPhaos?: 1 | 2 | 3;
  priseEnChargeConfirmee: boolean;
  bonCommandeUrl?: string | null;
  unitesEnTransit: number;
  produitsReserves: ReservedProductSummaryDto[];
}

export interface SynchroniserCommandeInput {
  reference_dolibarr: string;
  bon_commande_ref?: string;
  client_tiers_id?: string;
  client_nom?: string;
  date_commande?: string;
  produit_ids?: string[];
  numeros_serie?: string[];
  quantite?: number;
}

@Injectable()
export class CommandesService {
  private readonly logger = new Logger(CommandesService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Commande)
    private readonly commandeRepository: Repository<Commande>,
    @InjectRepository(CommandeProduit)
    private readonly commandeProduitRepository: Repository<CommandeProduit>,
    @InjectRepository(Produit)
    private readonly produitRepository: Repository<Produit>,
    @InjectRepository(CodeQR)
    private readonly codeQrRepository: Repository<CodeQR>,
    private readonly dolibarrApiClient: DolibarrApiClient,
  ) {}

  private calculerUnitesEnTransit(commande: Commande): number {
    return (commande.produitsReserves ?? []).reduce((acc, cp) => {
      const produit = cp.produit;
      if (!produit) return acc;
      if (produit.statut_stock === StatutStock.EN_TRANSIT) {
        return acc + Math.max(produit.unites_en_transit ?? 0, cp.quantite_reservee ?? 1);
      }
      return acc + (produit.unites_en_transit ?? 0);
    }, 0);
  }

  private mapperCommandeLocale(commande: Commande, clientNom?: string): OrderSummaryDetailsDto {
    const produitsReserves: ReservedProductSummaryDto[] = (
      commande.produitsReserves ?? []
    ).map((cp) => ({
      produitId: cp.produit_id,
      numeroSerie: cp.produit?.numero_serie ?? cp.produit_id,
      modele: cp.produit?.modele ?? 'Modèle PHAOS',
      quantiteReservee: cp.quantite_reservee,
      unitesEnTransit:
        cp.produit?.statut_stock === StatutStock.EN_TRANSIT
          ? Math.max(cp.produit.unites_en_transit ?? 0, cp.quantite_reservee ?? 1)
          : cp.produit?.unites_en_transit ?? 0,
      statutStock: cp.produit?.statut_stock ?? StatutStock.RESERVE,
      codeQr: cp.codeQr?.code ?? null,
      statutQr: cp.codeQr?.statut ?? null,
    }));

    const unitesEnTransit = this.calculerUnitesEnTransit(commande);

    return {
      id: commande.id,
      ref: commande.reference_dolibarr,
      bonCommandeRef: commande.bon_commande_ref,
      clientTiersId: commande.client_tiers_id,
      clientNom: clientNom || `Tiers #${commande.client_tiers_id}`,
      dateCommande: commande.date_commande.toISOString(),
      statutLibelle: 'Validée Dolibarr',
      nombreLignes: produitsReserves.length,
      unitesEnTransit,
      statutCommandePhaos: commande.statut_commande,
      codeStatutPhaos: commande.codeStatut,
      priseEnChargeConfirmee: true,
      bonCommandeUrl: `/api/v1/commandes/${commande.id}/bon-commande`,
      produitsReserves,
    };
  }

  async listerCommandesDolibarrValidees(
    search?: string,
  ): Promise<DolibarrOrderSummaryDto[]> {
    const resultats: DolibarrOrderSummaryDto[] = [];

    try {
      const orders = await this.dolibarrApiClient.get<Record<string, unknown>[]>(
        '/orders',
        {
          sqlfilters: '(t.fk_statut:=:1)',
          limit: 100,
        },
      );

      if (Array.isArray(orders)) {
        for (const o of orders) {
          const ref = String(o.ref ?? o.id ?? '');
          const tiersId = String(o.socid ?? o.fk_soc ?? 'TIERS-DOLIBARR');
          const clientNom = String(
            o.thirdparty_name ?? o.socname ?? `Client Dolibarr #${tiersId}`,
          );
          const dateTimestamp = Number(o.date_commande ?? o.date ?? 0);
          const dateIso =
            dateTimestamp > 0
              ? new Date(dateTimestamp * 1000).toISOString()
              : new Date().toISOString();

          resultats.push({
            id: String(o.id ?? ref),
            ref,
            bonCommandeRef: String(o.ref_client ?? `BC-${ref}`),
            clientTiersId: tiersId,
            clientNom,
            dateCommande: dateIso,
            montantTotal:
              o.total_ttc !== undefined ? Number(o.total_ttc) : undefined,
            devise: String(o.multicurrency_code ?? 'MGA'),
            statutLibelle: 'Validée Dolibarr (1)',
            nombreLignes: Array.isArray(o.lines) ? o.lines.length : undefined,
            unitesEnTransit: 0,
          });
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Dolibarr /orders indisponible ou non configuré (${msg}) — bascule sur les commandes locales PHAOS.`,
      );
    }

    const locales = await this.commandeRepository.find({
      relations: {
        produitsReserves: {
          produit: true,
        },
      },
      order: { date_commande: 'DESC' },
      take: 100,
    });

    const transitParRef = new Map<string, number>();
    for (const loc of locales) {
      transitParRef.set(loc.reference_dolibarr, this.calculerUnitesEnTransit(loc));
    }

    for (const item of resultats) {
      if (transitParRef.has(item.ref)) {
        item.unitesEnTransit = transitParRef.get(item.ref) ?? 0;
      }
    }

    const refsExistantes = new Set(resultats.map((r) => r.ref));
    for (const loc of locales) {
      if (!refsExistantes.has(loc.reference_dolibarr)) {
        resultats.push({
          id: loc.id,
          ref: loc.reference_dolibarr,
          bonCommandeRef: loc.bon_commande_ref,
          clientTiersId: loc.client_tiers_id,
          clientNom: `Tiers #${loc.client_tiers_id}`,
          dateCommande: loc.date_commande.toISOString(),
          statutLibelle:
            loc.statut_commande === StatutCommande.VALIDEE
              ? 'Validée PHAOS (1)'
              : loc.statut_commande,
          nombreLignes: loc.produitsReserves?.length ?? 0,
          unitesEnTransit: this.calculerUnitesEnTransit(loc),
        });
      }
    }

    const q = search?.trim().toLowerCase();
    if (!q) {
      return resultats;
    }

    return resultats.filter((item) =>
      [item.ref, item.bonCommandeRef, item.clientNom, item.clientTiersId]
        .filter(Boolean)
        .some((field) => field.toLowerCase().includes(q)),
    );
  }

  async listerCommandesLocales(): Promise<OrderSummaryDetailsDto[]> {
    const locales = await this.commandeRepository.find({
      relations: {
        produitsReserves: {
          produit: true,
          codeQr: true,
        },
      },
      order: { date_creation: 'DESC' },
    });

    return locales.map((c) => this.mapperCommandeLocale(c));
  }

  async obtenirDetailCommande(idOuRef: string): Promise<OrderSummaryDetailsDto> {
    const clean = idOuRef.trim();
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        clean,
      );

    const locale = await this.commandeRepository.findOne({
      where: isUuid
        ? [{ id: clean }, { reference_dolibarr: clean }]
        : [{ reference_dolibarr: clean }, { bon_commande_ref: clean }],
      relations: {
        expeditions: true,
        produitsReserves: {
          produit: true,
          codeQr: true,
        },
      },
    });

    if (locale) {
      return this.mapperCommandeLocale(locale);
    }

    try {
      const o = await this.dolibarrApiClient.get<Record<string, unknown>>(
        `/orders/${encodeURIComponent(clean)}`,
      );
      if (o && o.id) {
        const ref = String(o.ref ?? clean);
        const tiersId = String(o.socid ?? o.fk_soc ?? 'TIERS-DOLIBARR');
        const dateTs = Number(o.date_commande ?? o.date ?? 0);
        return {
          id: String(o.id),
          ref,
          bonCommandeRef: String(o.ref_client ?? `BC-${ref}`),
          clientTiersId: tiersId,
          clientNom: String(o.thirdparty_name ?? `Client Dolibarr #${tiersId}`),
          dateCommande:
            dateTs > 0
              ? new Date(dateTs * 1000).toISOString()
              : new Date().toISOString(),
          montantTotal: o.total_ttc !== undefined ? Number(o.total_ttc) : undefined,
          devise: String(o.multicurrency_code ?? 'MGA'),
          statutLibelle: 'Validée Dolibarr (1)',
          priseEnChargeConfirmee: false,
          bonCommandeUrl: null,
          unitesEnTransit: 0,
          produitsReserves: [],
        };
      }
    } catch {
      // Fallthrough
    }

    throw new NotFoundException(`Commande "${idOuRef}" introuvable.`);
  }

  async synchroniserCommande(
    input: SynchroniserCommandeInput,
  ): Promise<OrderSummaryDetailsDto> {
    const refDolibarr = input.reference_dolibarr?.trim();
    if (!refDolibarr) {
      throw new BadRequestException(
        'La référence de commande Dolibarr est obligatoire.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const commandeRepo = manager.getRepository(Commande);
      const cpRepo = manager.getRepository(CommandeProduit);
      const produitRepo = manager.getRepository(Produit);
      const qrRepo = manager.getRepository(CodeQR);

      let commande = await commandeRepo.findOne({
        where: { reference_dolibarr: refDolibarr },
        relations: {
          produitsReserves: {
            produit: true,
            codeQr: true,
          },
        },
      });

      if (!commande) {
        commande = commandeRepo.create({
          reference_dolibarr: refDolibarr,
          bon_commande_ref:
            input.bon_commande_ref?.trim() || `BC-${refDolibarr}`,
          statut_commande: CODE_STATUT_COMMANDE[1],
          client_tiers_id: input.client_tiers_id?.trim() || 'TIERS-DOLIBARR',
          date_commande: input.date_commande
            ? new Date(input.date_commande)
            : new Date(),
        });
        commande = await commandeRepo.save(commande);
      }

      let produitsAReserver: Produit[] = [];
      if (input.produit_ids && input.produit_ids.length > 0) {
        produitsAReserver = await produitRepo.find({
          where: { id: In(input.produit_ids) },
          relations: { codeQr: true },
        });
      } else if (input.numeros_serie && input.numeros_serie.length > 0) {
        produitsAReserver = await produitRepo.find({
          where: { numero_serie: In(input.numeros_serie) },
          relations: { codeQr: true },
        });
      } else if (!commande.produitsReserves || commande.produitsReserves.length === 0) {
        produitsAReserver = await produitRepo.find({
          where: { statut_stock: StatutStock.EN_STOCK },
          relations: { codeQr: true },
          take: Math.max(1, Math.min(50, input.quantite ?? 5)),
          order: { date_creation: 'ASC' },
        });
      }

      const existantsIds = new Set(
        (commande.produitsReserves ?? []).map((cp) => cp.produit_id),
      );

      for (const produit of produitsAReserver) {
        if (existantsIds.has(produit.id)) {
          continue;
        }

        produit.statut_stock = StatutStock.RESERVE;
        await produitRepo.save(produit);

        if (produit.codeQr) {
          produit.codeQr.statut = StatutCodeQr.RESERVE;
          await qrRepo.save(produit.codeQr);
        }

        const ligne = cpRepo.create({
          commande_id: commande.id,
          produit_id: produit.id,
          code_qr_id: produit.code_qr_id ?? produit.codeQr?.id,
          quantite_reservee: Math.max(1, produit.unites ?? 1),
        });
        await cpRepo.save(ligne);
      }

      const complete = await commandeRepo.findOne({
        where: { id: commande.id },
        relations: {
          produitsReserves: {
            produit: true,
            codeQr: true,
          },
        },
      });

      this.logger.log(
        `Commande ${refDolibarr} synchronisée dans PHAOS (ID=${commande.id}, ${complete?.produitsReserves?.length ?? 0} produit(s) réservé(s)).`,
      );

      return this.mapperCommandeLocale(complete!, input.client_nom);
    });
  }

  async genererExportBonCommande(idOuRef: string): Promise<{
    filename: string;
    content: string;
  }> {
    const detail = await this.obtenirDetailCommande(idOuRef);
    const lignes = [
      `BON DE COMMANDE DOLIBARR / SYSTEME PHAOS`,
      `Référence commande : ${detail.ref}`,
      `Référence Bon de commande : ${detail.bonCommandeRef}`,
      `Client / Tiers : ${detail.clientNom} (${detail.clientTiersId})`,
      `Date commande : ${detail.dateCommande}`,
      `Statut PHAOS : ${detail.statutCommandePhaos ?? 'validee'}`,
      `Unités en transit : ${detail.unitesEnTransit}`,
      ``,
      `Numero_Serie;Modele;Code_QR;Quantite;Unites_En_Transit;Statut_Stock`,
      ...detail.produitsReserves.map(
        (p) =>
          `${p.numeroSerie};${p.modele};${p.codeQr ?? ''};${p.quantiteReservee};${p.unitesEnTransit};${p.statutStock}`,
      ),
    ];

    return {
      filename: `bon-commande-${detail.bonCommandeRef || detail.ref}.csv`,
      content: lignes.join('\n'),
    };
  }
}