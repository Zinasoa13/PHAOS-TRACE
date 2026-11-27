import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Produit } from './entities/produit.entity';

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Produit)
    private readonly produitsRepository: Repository<Produit>,
  ) {}

  async rechercher(query: string): Promise<Produit[]> {
    const valeur = query?.trim();
    if (!valeur) return [];

    // Les QR actuels encodent l’URL de la fiche avec le numéro de série en dernier segment.
    let identifiant = valeur;
    try {
      const url = new URL(valeur);
      const segments = url.pathname.split('/').filter(Boolean);
      const dernierSegment = segments[segments.length - 1];
      if (dernierSegment) identifiant = decodeURIComponent(dernierSegment);
    } catch {
      // Une saisie qui n’est pas une URL est recherchée telle quelle.
    }

    const qb = this.produitsRepository
      .createQueryBuilder('produit')
      .leftJoinAndSelect('produit.codeQr', 'codeQr')
      .where('produit.numero_serie ILIKE :partiel', { partiel: `%${identifiant}%` })
      .orWhere('codeQr.code = :code', { code: valeur })
      .orWhere('codeQr.id = :id', { id: valeur });

    const produits = await qb.orderBy('produit.numero_serie', 'ASC').take(20).getMany();
    if (produits.length) return produits;
    throw new NotFoundException('Produit non trouvé');
  }

  async trouverParId(id: string): Promise<Produit> {
    const produit = await this.produitsRepository.findOne({
      where: { id },
      relations: { codeQr: true },
    });
    if (!produit) throw new NotFoundException('Produit non trouvé');
    return produit;
  }
}
