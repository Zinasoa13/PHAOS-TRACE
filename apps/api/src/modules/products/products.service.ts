import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Produit } from './entities/produit.entity';
import { DolibarrApiClient, FicheProduitDolibarr } from '../dolibarr/infrastructure/dolibarr-api.client';

const DOLIBARR_CACHE_TTL_MS = 5 * 60 * 1000;

interface FicheProduitCommerciale {
  libelle: string | null;
  description: string | null;
  prix_reference: number | null;
  reference: string | null;
}

interface EntreeCacheDolibarr {
  expireA: number;
  fiche: FicheProduitDolibarr;
}

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);
  constructor(
    @InjectRepository(Produit)
    private readonly produitsRepository: Repository<Produit>,
    private readonly dolibarrApiClient: DolibarrApiClient,
  ) {}

  private readonly cacheDolibarr = new Map<string, EntreeCacheDolibarr>();
  private readonly requetesDolibarrEnCours = new Map<
    string,
    Promise<FicheProduitDolibarr>
  >();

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

  async obtenirDetails(id: string) {
    const produit = await this.produitsRepository.findOne({
      where: { id },
      relations: { codeQr: true, lotProduit: true, lotImport: true },
    });
    if (!produit) throw new NotFoundException('Produit non trouvé');

    const idDolibarr = produit.id_produit_dolibarr?.trim();
    if (!idDolibarr) {
      return this.assemblerDetails(produit, null, 'Produit non synchronisé avec Dolibarr.');
    }

    try {
      const fiche = await this.recupererFicheDolibarrAvecCache(idDolibarr);
      return this.assemblerDetails(produit, fiche);
    } catch (error) {
      this.logger.warn(
        `Fiche Dolibarr indisponible pour le produit PHAOS ${produit.id}: ${error instanceof Error ? error.message : 'erreur inconnue'}`,
      );
      return this.assemblerDetails(
        produit,
        null,
        'Dolibarr est momentanément indisponible. Les données locales sont affichées.',
      );
    }
  }

  private async recupererFicheDolibarrAvecCache(
    id: string,
  ): Promise<FicheProduitDolibarr> {
    const maintenant = Date.now();
    const entree = this.cacheDolibarr.get(id);
    if (entree && entree.expireA > maintenant) return entree.fiche;
    if (entree) this.cacheDolibarr.delete(id);

    const requeteExistante = this.requetesDolibarrEnCours.get(id);
    if (requeteExistante) return requeteExistante;

    const requete = this.dolibarrApiClient
      .recupererFicheProduit(id)
      .then((fiche) => {
        const maintenant = Date.now();
        for (const [cle, entreeCache] of this.cacheDolibarr) {
          if (entreeCache.expireA <= maintenant) this.cacheDolibarr.delete(cle);
        }
        if (this.cacheDolibarr.size >= 500 && !this.cacheDolibarr.has(id)) {
          const premiereCle = this.cacheDolibarr.keys().next().value;
          if (premiereCle) this.cacheDolibarr.delete(premiereCle);
        }
        this.cacheDolibarr.set(id, {
          fiche,
          expireA: maintenant + DOLIBARR_CACHE_TTL_MS,
        });
        return fiche;
      })
      .finally(() => this.requetesDolibarrEnCours.delete(id));
    this.requetesDolibarrEnCours.set(id, requete);
    return requete;
  }

  private assemblerDetails(
    produit: Produit,
    ficheDolibarr: FicheProduitDolibarr | null,
    messageInformation?: string,
  ) {
    const prix = ficheDolibarr?.price ?? ficheDolibarr?.price_ttc;
    const detailsCommerciaux: FicheProduitCommerciale = {
      libelle: ficheDolibarr?.label || produit.modele || null,
      description: ficheDolibarr?.description || null,
      prix_reference:
        prix === undefined || prix === null || prix === ''
          ? null
          : Number.isFinite(Number(prix))
            ? Number(prix)
            : null,
      reference: ficheDolibarr?.ref || null,
    };

    return {
      ...produit,
      donnees_commerciales: detailsCommerciaux,
      dolibarr_indisponible: !ficheDolibarr,
      source_donnees: ficheDolibarr ? 'dolibarr' : 'local_fallback',
      ...(messageInformation ? { message_information: messageInformation } : {}),
    };
  }
}
