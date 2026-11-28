import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Transfert } from './entities/transfert.entity';
import {
  StatutTransfert,
  estTransitionTransfertAutorisee,
} from './enums/statut-transfert.enum';
import { Produit, StatutStock } from '../products/entities/produit.entity';
import { Entrepot } from '../entrepots/entities/entrepot.entity';

export interface AssocierProduitsTransfertInput {
  transfertId: string;
  produitIds: string[];
  latitudeExpedition?: number;
  longitudeExpedition?: number;
  dateExpedition?: Date;
}

export interface ChangerStatutTransfertInput {
  transfertId: string;
  prochainStatut: StatutTransfert;
  quantiteRecue?: number;
  quantiteBrouillonDeduction?: number;
  latitudeReception?: number;
  longitudeReception?: number;
  dateReception?: Date;
}

@Injectable()
export class TransfertsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Transfert)
    private readonly transfertRepository: Repository<Transfert>,
    @InjectRepository(Produit)
    private readonly produitRepository: Repository<Produit>,
    @InjectRepository(Entrepot)
    private readonly entrepotRepository: Repository<Entrepot>,
  ) {}

  async trouverParId(id: string): Promise<Transfert> {
    const transfert = await this.transfertRepository.findOne({
      where: { id },
      relations: {
        entrepotSource: true,
        entrepotDestination: true,
        produits: true,
      },
    });

    if (!transfert) {
      throw new NotFoundException(`Transfert introuvable : ${id}`);
    }

    return transfert;
  }

  async associerProduitsEnMasse(
    input: AssocierProduitsTransfertInput,
  ): Promise<Transfert> {
    return this.dataSource.transaction(async (manager) => {
      const transfertRepo = manager.getRepository(Transfert);
      const produitRepo = manager.getRepository(Produit);
      const entrepotRepo = manager.getRepository(Entrepot);

      const transfert = await transfertRepo.findOne({
        where: { id: input.transfertId },
        relations: {
          produits: true,
        },
      });

      if (!transfert) {
        throw new NotFoundException(`Transfert introuvable : ${input.transfertId}`);
      }

      const [source, destination] = await Promise.all([
        entrepotRepo.findOne({ where: { id: transfert.entrepot_source_id } }),
        entrepotRepo.findOne({ where: { id: transfert.entrepot_destination_id } }),
      ]);

      if (!source || !destination) {
        throw new NotFoundException(
          'Entrepôt source ou entrepôt destination introuvable.',
        );
      }

      if (source.id === destination.id) {
        throw new BadRequestException(
          "L'entrepôt source et l'entrepôt destination doivent être différents.",
        );
      }

      const uniqueIds = Array.from(new Set(input.produitIds));
      if (uniqueIds.length === 0) {
        throw new BadRequestException(
          'Au moins un produit doit être fourni pour le transfert.',
        );
      }

      const produits = await produitRepo.find({
        where: { id: In(uniqueIds) },
        relations: {
          codeQr: true,
          transferts: true,
        },
      });

      if (produits.length !== uniqueIds.length) {
        throw new NotFoundException(
          'Un ou plusieurs produits spécifiés sont introuvables.',
        );
      }

      let totalUnites = 0;
      for (const produit of produits) {
        produit.verifierEligibiliteDistributionOuTransfert();
        const unites = Math.max(1, produit.unites ?? 1);
        produit.unites_en_transit = (produit.unites_en_transit ?? 0) + unites;
        produit.statut_stock = StatutStock.EN_TRANSIT;
        totalUnites += unites;
      }

      await produitRepo.save(produits);

      const existants = transfert.produits ?? [];
      const mapProduits = new Map<string, Produit>();
      for (const p of existants) {
        mapProduits.set(p.id, p);
      }
      for (const p of produits) {
        mapProduits.set(p.id, p);
      }

      transfert.produits = Array.from(mapProduits.values());
      transfert.quantite_expediee =
        (transfert.quantite_expediee ?? 0) + totalUnites;
      transfert.latitude_expedition =
        input.latitudeExpedition ?? transfert.latitude_expedition;
      transfert.longitude_expedition =
        input.longitudeExpedition ?? transfert.longitude_expedition;
      transfert.date_expedition =
        input.dateExpedition ?? transfert.date_expedition ?? new Date();

      if (
        transfert.statut === StatutTransfert.INITIE &&
        estTransitionTransfertAutorisee(
          transfert.statut,
          StatutTransfert.EN_TRANSIT,
        )
      ) {
        transfert.transitionnerVers(StatutTransfert.EN_TRANSIT);
      }

      return transfertRepo.save(transfert);
    });
  }

  async changerStatut(input: ChangerStatutTransfertInput): Promise<Transfert> {
    return this.dataSource.transaction(async (manager) => {
      const transfertRepo = manager.getRepository(Transfert);
      const produitRepo = manager.getRepository(Produit);

      const transfert = await transfertRepo.findOne({
        where: { id: input.transfertId },
        relations: {
          produits: true,
        },
      });

      if (!transfert) {
        throw new NotFoundException(`Transfert introuvable : ${input.transfertId}`);
      }

      if (
        !estTransitionTransfertAutorisee(
          transfert.statut,
          input.prochainStatut,
        )
      ) {
        throw new BadRequestException(
          `Transition de statut interdite : "${transfert.statut}" -> "${input.prochainStatut}".`,
        );
      }

      transfert.transitionnerVers(input.prochainStatut);

      if (input.quantiteRecue !== undefined) {
        transfert.quantite_recue = input.quantiteRecue;
      }
      if (input.quantiteBrouillonDeduction !== undefined) {
        transfert.quantite_brouillon_deduction =
          input.quantiteBrouillonDeduction;
      }
      if (input.latitudeReception !== undefined) {
        transfert.latitude_reception = input.latitudeReception;
      }
      if (input.longitudeReception !== undefined) {
        transfert.longitude_reception = input.longitudeReception;
      }
      if (
        input.prochainStatut === StatutTransfert.RECEPTION_BROUILLON ||
        input.prochainStatut === StatutTransfert.VALIDE
      ) {
        transfert.date_reception =
          input.dateReception ?? transfert.date_reception ?? new Date();
      }

      if (
        input.prochainStatut === StatutTransfert.VALIDE &&
        transfert.produits &&
        transfert.produits.length > 0
      ) {
        for (const produit of transfert.produits) {
          const unites = Math.max(1, produit.unites ?? 1);
          produit.unites_en_transit = Math.max(
            0,
            (produit.unites_en_transit ?? 0) - unites,
          );
          if (produit.unites_en_transit === 0) {
            produit.statut_stock = StatutStock.EN_STOCK;
          }
        }
        await produitRepo.save(transfert.produits);
      }

      return transfertRepo.save(transfert);
    });
  }
}