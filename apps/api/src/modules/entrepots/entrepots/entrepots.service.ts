import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Entrepot } from '../entities/entrepot.entity';
import { Produit, StatutStock } from '../../products/entities/produit.entity';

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
  constructor(
    @InjectRepository(Entrepot)
    private readonly entrepotRepository: Repository<Entrepot>,
    @InjectRepository(Produit)
    private readonly produitRepository: Repository<Produit>,
  ) {}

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