import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, In, IsNull, Repository } from 'typeorm';
import { Produit, StatutConformite } from './entities/produit.entity';
import { LotProduit } from './entities/lot-produit.entity';
import { LotImport } from '../imports/entities/lot-import.entity';
import { CodeQR } from '../qr/entities/code-qr.entity';
import { AlerteAnomalie } from '../qr/entities/alerte-anomalie.entity';
import { Distribution } from '../distributions/entities/distribution.entity/distribution.entity';
import { PiecePreuve } from '../inventaire/entities/piece-preuve.entity';
import { Beneficiaire } from '../beneficiaires/entities/beneficiaire.entity';
import { DolibarrApiClient, FicheProduitDolibarr } from '../dolibarr/infrastructure/dolibarr-api.client';
import { ControleInventaire } from '../inventaire/entities/controle-inventaire.entity';
import { CartographieQueryDto } from './dto/cartographie-query.dto';
import { User } from '../identity/users/entities/user.entity';
import { verifierAccesProduit } from './product-access';

const DOLIBARR_CACHE_TTL_MS = 5 * 60 * 1000;

export interface FicheProduitCommerciale {
  libelle: string | null;
  description: string | null;
  prix_reference: number | null;
  reference: string | null;
}

interface EntreeCacheDolibarr {
  expireA: number;
  fiche: FicheProduitDolibarr;
}

export type NaturePointTrajet = 'entrepot' | 'transit' | 'distribution';

export interface PointTrajetProduit {
  id: string;
  produitId: string;
  horodatage: Date;
  nature: NaturePointTrajet;
  evenement: string;
  latitude: number;
  longitude: number;
  lieu: string | null;
  responsable: string | null;
  statut: string | null;
  scoreRisque: string | null;
  indicateursTerritoriaux: {
    passagesLieu: number;
    anomaliesLieu: number;
    totalPassages: number;
  };
}

/** Caractéristiques techniques et de conformité d'un lot de produits. */
export interface CaracteristiquesLotProduit {
  modele: string | null;
  categorie: string | null;
  combustible: string | null;
  materiau: string | null;
  prix_indicatif: number | null;
  masse: number | null;
  rendement: number | null;
  economie_combustible: number | null;
  chambre_combustion: string | null;
  epaisseur_insert: number | null;
  epaisseur_coque: number | null;
  hauteur_pose_marmite: number | null;
  dimensions: string | null;
  duree_vie: string | null;
  norme_reference: string;
  resultat_essai: string;
  statut_conformite: string | null;
  unites: number;
}

/** Lot proposé dans la liste déroulante du formulaire entreprise. */
export interface LotProduitOption {
  id: string;
  code_lot: string;
  signature_caracteristiques: string | null;
  id_entreprise_ref: string | null;
  entreprise_id: string | null;
  deja_rattache: boolean;
  nombre_produits: number;
  unites: number;
  reference_lot_groupee: string | null;
  reference_unique: string | null;
  references_produits: string[];
  caracteristiques: CaracteristiquesLotProduit;
}

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);
  constructor(
    @InjectRepository(Produit)
    private readonly produitsRepository: Repository<Produit>,
    @InjectRepository(LotProduit)
    private readonly lotsProduitRepository: Repository<LotProduit>,
    @InjectRepository(ControleInventaire)
    private readonly controleRepository: Repository<ControleInventaire>,
    private readonly dolibarrApiClient: DolibarrApiClient,
    @Optional()
    private readonly dataSource?: DataSource,
  ) {}

  private readonly cacheDolibarr = new Map<string, EntreeCacheDolibarr>();
  private readonly requetesDolibarrEnCours = new Map<
    string,
    Promise<FicheProduitDolibarr>
  >();

  /**
   * Liste les lots de produits proposés dans la liste déroulante du formulaire
   * de création / modification d'entreprise.
   *
   * - Superadmin sans `entrepriseId` : uniquement les lots non rattachés.
   * - Superadmin avec `entrepriseId` : les lots de l'entreprise + les lots non
   *   rattachés, afin de pouvoir compléter un rattachement existant.
   * - Utilisateur entreprise : uniquement les lots de sa propre entreprise.
   *
   * Les références unique (`CODE_ENTREPRISE-id_produit`) et de lot groupé
   * (`code_lot-numéro_série`) sont calculées à la volée : aucune colonne
   * supplémentaire n'est nécessaire.
   */
  async listerLotsProduit(
    entrepriseId: string | undefined,
    user: User,
  ): Promise<LotProduitOption[]> {
    const role: string | undefined =
      typeof user.role === 'string' ? user.role : user.role?.name;
    const estSuperAdmin = role === 'SUPER_ADMIN' || role === 'SUPERADMIN';

    let filtreEntreprise = entrepriseId?.trim() || undefined;
    if (!estSuperAdmin) {
      const organisationId =
        user.organizationId ||
        (user as User & { entrepriseId?: string }).entrepriseId;
      if (!organisationId) {
        throw new ForbiddenException(
          'Accès refusé : aucun rattachement entreprise pour cet utilisateur.',
        );
      }
      filtreEntreprise = organisationId;
    }

    const where = !estSuperAdmin
      ? { id_entreprise_ref: filtreEntreprise }
      : filtreEntreprise
        ? [
            { id_entreprise_ref: filtreEntreprise },
            { id_entreprise_ref: IsNull() },
          ]
        : { id_entreprise_ref: IsNull() };

    const lots = await this.lotsProduitRepository.find({
      where,
      relations: { produits: true },
      order: { code_lot: 'ASC' },
    });

    return lots
      .filter((lot) => (lot.produits?.length ?? 0) > 0)
      .map((lot) => this.construireOptionLot(lot))
      .sort((a, b) => a.code_lot.localeCompare(b.code_lot));
  }

  /** Assemble l'option de lot (caractéristiques, unités et références). */
  private construireOptionLot(lot: LotProduit): LotProduitOption {
    const produits = [...(lot.produits ?? [])].sort((a, b) =>
      a.numero_serie.localeCompare(b.numero_serie),
    );
    const representant = produits[0];
    const unites = produits.reduce(
      (total, produit) =>
        total + (Number.isFinite(produit.unites) ? produit.unites : 1),
      0,
    );

    const codeEntreprise = representant?.entreprise?.trim() || 'PHAOS';
    const identifiantProduit =
      representant?.id_produit?.trim() || representant?.numero_serie;
    const referenceUnique = representant
      ? `${codeEntreprise}-${identifiantProduit}`
      : null;
    const referencesProduits = produits.map(
      (produit) => `${lot.code_lot}-${produit.numero_serie}`,
    );

    const caracteristiques: CaracteristiquesLotProduit = {
      modele: representant?.modele ?? null,
      categorie: representant?.categorie ?? null,
      combustible: representant?.combustible ?? null,
      materiau: representant?.materiau ?? null,
      prix_indicatif: representant?.prix_indicatif ?? null,
      masse: representant?.masse ?? null,
      rendement: representant?.rendement ?? null,
      economie_combustible: representant?.economie_combustible ?? null,
      chambre_combustion: representant?.chambre_combustion ?? null,
      epaisseur_insert: representant?.epaisseur_insert ?? null,
      epaisseur_coque: representant?.epaisseur_coque ?? null,
      hauteur_pose_marmite: representant?.hauteur_pose_marmite ?? null,
      dimensions: representant?.dimensions ?? null,
      duree_vie: representant?.duree_vie ?? null,
      norme_reference: this.determinerNormeReference(representant?.combustible),
      resultat_essai: this.determinerResultatEssai(
        representant?.statut_conformite,
        representant?.motifs_non_conformite,
      ),
      statut_conformite: representant?.statut_conformite ?? null,
      unites,
    };

    return {
      id: lot.id,
      code_lot: lot.code_lot,
      signature_caracteristiques: lot.signature_caracteristiques ?? null,
      id_entreprise_ref: lot.id_entreprise_ref ?? null,
      entreprise_id: lot.id_entreprise_ref ?? null,
      deja_rattache: Boolean(lot.id_entreprise_ref),
      nombre_produits: produits.length,
      unites,
      reference_lot_groupee: representant
        ? `${lot.code_lot}-${representant.numero_serie}`
        : lot.code_lot,
      reference_unique: referenceUnique,
      references_produits: referencesProduits,
      caracteristiques,
    };
  }

  /**
   * Norme de référence applicable au produit selon son combustible :
   * NMG 106-3/2025 pour le bois de feu, NMG 106-1/2025 pour le charbon de bois
   * et le biocharbon.
   */
  private determinerNormeReference(
    combustible: string | null | undefined,
  ): string {
    const valeur = (combustible ?? '').toLowerCase();
    const estBoisDeFeu =
      valeur.includes('bois de feu') ||
      (valeur.includes('bois') && !valeur.includes('charbon'));
    return estBoisDeFeu ? 'NMG 106-3/2025' : 'NMG 106-1/2025';
  }

  /** Synthétise le résultat d'essai à partir du statut de conformité. */
  private determinerResultatEssai(
    statut: StatutConformite | null | undefined,
    motifs: string[] | null | undefined,
  ): string {
    switch (statut) {
      case StatutConformite.CONFORME:
      case StatutConformite.VALIDE:
        return 'Satisfaisant';
      case StatutConformite.NON_CONFORME:
      case StatutConformite.NON_CONFORME_MINEUR:
      case StatutConformite.NON_CONFORME_MAJEUR:
        return motifs && motifs.length > 0
          ? `Non satisfaisant — ${motifs.join(', ')}`
          : 'Non satisfaisant';
      case StatutConformite.EN_ATTENTE:
        return 'En attente d’essai';
      default:
        return 'Non renseigné';
    }
  }

  async rechercher(query: string, user: User): Promise<Produit[]> {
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
      .where(new Brackets((conditions) => conditions
        .where('produit.numero_serie ILIKE :partiel', { partiel: `%${identifiant}%` })
        .orWhere('produit.id_produit ILIKE :partiel', { partiel: `%${identifiant}%` })
        .orWhere('produit.reference_lot ILIKE :partiel', { partiel: `%${identifiant}%` })
        .orWhere('produit.modele ILIKE :partiel', { partiel: `%${identifiant}%` })
        .orWhere('codeQr.code = :code', { code: valeur })
        .orWhere('codeQr.id = :id', { id: valeur })));

    const role: string | undefined = typeof user.role === 'string' ? user.role : user.role?.name;
    if (role !== 'SUPER_ADMIN' && role !== 'SUPERADMIN') {
      const entrepriseUtilisateur = user.organizationId || (user as User & { entrepriseId?: string }).entrepriseId;
      if (!entrepriseUtilisateur) throw new ForbiddenException('Accès refusé : produit rattaché à une autre organisation');
      qb.innerJoin('produit.lotProduit', 'lotProduit')
        .andWhere('lotProduit.id_entreprise_ref = :organizationId', { organizationId: entrepriseUtilisateur });
    }

    const produits = await qb.orderBy('produit.numero_serie', 'ASC').take(20).getMany();
    if (produits.length) return produits;

    // Distingue un identifiant valide appartenant à une autre structure d'un code inexistant.
    if (role !== 'SUPER_ADMIN' && role !== 'SUPERADMIN') {
      const correspondanceExacte = await this.produitsRepository
        .createQueryBuilder('produit')
        .leftJoin('produit.codeQr', 'codeQr')
        .where('produit.numero_serie = :identifiant', { identifiant })
        .orWhere('codeQr.code = :code', { code: valeur })
        .orWhere('codeQr.id = :id', { id: valeur })
        .getOne();
      if (correspondanceExacte) {
        const lot = await this.produitsRepository.findOne({
          where: { id: correspondanceExacte.id },
          relations: { lotProduit: true },
        });
        verifierAccesProduit(user, lot?.lotProduit?.id_entreprise_ref);
      }
    }
    throw new NotFoundException('Produit non trouvé');
  }

  async trouverParId(id: string, user: User): Promise<Produit> {
    const produit = await this.produitsRepository.findOne({
      where: { id },
      relations: { codeQr: true, lotProduit: true },
    });
    if (!produit) throw new NotFoundException('Produit non trouvé');
    verifierAccesProduit(user, produit.lotProduit?.id_entreprise_ref);
    return produit;
  }

  async obtenirDetails(id: string, user: User) {
    const produit = await this.produitsRepository.findOne({
      where: { id },
      relations: { codeQr: true, lotProduit: true, lotImport: true },
    });
    if (!produit) throw new NotFoundException('Produit non trouvé');
    verifierAccesProduit(user, produit.lotProduit?.id_entreprise_ref);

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

  async obtenirTrajet(
    produitId: string,
    filtres: CartographieQueryDto,
    user: User,
  ) {
    const produit = await this.produitsRepository.findOne({
      where: { id: produitId },
      relations: { lotProduit: true },
    });
    if (!produit) throw new NotFoundException('Produit non trouvé');
    verifierAccesProduit(user, produit.lotProduit?.id_entreprise_ref);

    const dateDebut = filtres.dateDebut ? new Date(filtres.dateDebut) : null;
    const dateFin = filtres.dateFin ? new Date(filtres.dateFin) : null;
    const dateFinExclusive = dateFin && /^\d{4}-\d{2}-\d{2}$/.test(filtres.dateFin!)
      ? new Date(dateFin.getTime() + 24 * 60 * 60 * 1000)
      : null;
    if (dateDebut && dateFin && dateDebut > (dateFinExclusive || dateFin)) {
      throw new BadRequestException('dateDebut doit précéder ou égaler dateFin.');
    }

    const modeleFiltre = filtres.modele?.trim().toLocaleLowerCase();
    const produitCorrespond =
      (!filtres.entrepriseId || produit.lotProduit?.id_entreprise_ref === filtres.entrepriseId) &&
      (!filtres.statut || produit.statut_stock === filtres.statut) &&
      (!modeleFiltre || produit.modele.toLocaleLowerCase() === modeleFiltre);

    if (!produitCorrespond) {
      return {
        produitId: produit.id,
        numeroSerie: produit.numero_serie,
        points: [],
        agregats: this.calculerAgregats([]),
        filtres,
      };
    }

    const controles = await this.controleRepository
      .createQueryBuilder('controle')
      .innerJoin('controle.produits', 'produitLie', 'produitLie.id = :produitId', {
        produitId: produit.id,
      })
      .leftJoinAndSelect('controle.entrepot', 'entrepot')
      .orderBy('controle.date_creation', 'ASC')
      .getMany();

    const controlesFiltres = controles.filter((controle) => {
      const horodatage = controle.date_creation.getTime();
      if (dateDebut && horodatage < dateDebut.getTime()) return false;
      if (dateFinExclusive && horodatage >= dateFinExclusive.getTime()) return false;
      if (dateFin && !dateFinExclusive && horodatage > dateFin.getTime()) return false;
      return true;
    });

    const points: PointTrajetProduit[] = [];
    for (const controle of controlesFiltres) {
      const lieu = controle.lieu_entrepot || controle.entrepot?.libelle_lieu || controle.entrepot?.nom || null;
      const responsable = controle.nom_responsable || null;
      const statut = controle.statut || null;
      const scoreRisque = controle.score_risque || null;
      const entrepot = controle.entrepot;
      const coordsEntrepotValides = this.coordonneesValides(entrepot?.latitude, entrepot?.longitude);
      const coordsControleValides = this.coordonneesValides(controle.latitude, controle.longitude);

      if (coordsEntrepotValides) {
        points.push({
          id: `entrepot:${controle.id}`,
          produitId: produit.id,
          horodatage: controle.date_creation,
          nature: 'entrepot',
          evenement: `Passage à l’entrepôt ${entrepot?.nom || ''}`.trim(),
          latitude: entrepot!.latitude,
          longitude: entrepot!.longitude,
          lieu: entrepot?.libelle_lieu || entrepot?.nom || lieu,
          responsable,
          statut,
          scoreRisque,
          indicateursTerritoriaux: { passagesLieu: 0, anomaliesLieu: 0, totalPassages: 0 },
        });
      }

      if (coordsControleValides) {
        const mêmesCoordonneesQueEntrepot =
          coordsEntrepotValides &&
          controle.latitude === entrepot?.latitude &&
          controle.longitude === entrepot?.longitude;
        if (!mêmesCoordonneesQueEntrepot || points.length === 0) {
          points.push({
            id: `controle:${controle.id}`,
            produitId: produit.id,
            horodatage: controle.date_creation,
            nature: points.length === 0 ? 'entrepot' : 'transit',
            evenement: controle.type_controle,
            latitude: controle.latitude!,
            longitude: controle.longitude!,
            lieu,
            responsable,
            statut,
            scoreRisque,
            indicateursTerritoriaux: { passagesLieu: 0, anomaliesLieu: 0, totalPassages: 0 },
          });
        }
      }
    }

    const agregats = this.calculerAgregats(points);
    for (const point of points) {
      const territoire = agregats.parTerritoire.find((item) => item.lieu === (point.lieu || 'Lieu non précisé'));
      point.indicateursTerritoriaux = {
        passagesLieu: territoire?.passages ?? 0,
        anomaliesLieu: territoire?.anomalies ?? 0,
        totalPassages: agregats.nombrePoints,
      };
    }

    return {
      produitId: produit.id,
      numeroSerie: produit.numero_serie,
      points,
      agregats,
      filtres,
    };
  }

  private coordonneesValides(
    latitude: number | null | undefined,
    longitude: number | null | undefined,
  ): latitude is number {
    return (
      typeof latitude === 'number' &&
      Number.isFinite(latitude) &&
      typeof longitude === 'number' &&
      Number.isFinite(longitude) &&
      latitude >= -90 &&
      latitude <= 90 &&
      longitude >= -180 &&
      longitude <= 180
    );
  }

  private calculerAgregats(points: PointTrajetProduit[]) {
    const parTerritoire = new Map<string, { passages: number; anomalies: number; dernierPassage: Date }>();
    let distanceKm = 0;
    for (let index = 0; index < points.length; index += 1) {
      const point = points[index];
      const lieu = point.lieu || 'Lieu non précisé';
      const territoire = parTerritoire.get(lieu) ?? {
        passages: 0,
        anomalies: 0,
        dernierPassage: point.horodatage,
      };
      territoire.passages += 1;
      if (point.statut === 'anomalie' || point.scoreRisque === 'orange' || point.scoreRisque === 'rouge') {
        territoire.anomalies += 1;
      }
      if (point.horodatage > territoire.dernierPassage) territoire.dernierPassage = point.horodatage;
      parTerritoire.set(lieu, territoire);

      if (index > 0) distanceKm += this.distanceKm(points[index - 1], point);
    }

    return {
      nombrePoints: points.length,
      nombreEntrepots: points.filter((point) => point.nature === 'entrepot').length,
      nombreTransits: points.filter((point) => point.nature === 'transit').length,
      nombreAnomalies: points.filter(
        (point) => point.statut === 'anomalie' || point.scoreRisque === 'orange' || point.scoreRisque === 'rouge',
      ).length,
      distanceKm: Math.round(distanceKm * 100) / 100,
      premierPassage: points[0]?.horodatage ?? null,
      dernierPassage: points[points.length - 1]?.horodatage ?? null,
      parTerritoire: Array.from(parTerritoire, ([lieu, valeur]) => ({ lieu, ...valeur })),
    };
  }

  private distanceKm(a: PointTrajetProduit, b: PointTrajetProduit): number {
    const radians = (degres: number) => (degres * Math.PI) / 180;
    const deltaLat = radians(b.latitude - a.latitude);
    const deltaLon = radians(b.longitude - a.longitude);
    const lat1 = radians(a.latitude);
    const lat2 = radians(b.latitude);
    const facteur =
      Math.sin(deltaLat / 2) ** 2 +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(facteur), Math.sqrt(1 - facteur));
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

  /**
   * Tâche 2.5 — Supprime les produits importés et leurs dépendances (QR codes,
   * alertes, distributions, preuves, lots) dans une transaction TypeORM atomique.
   */
  async supprimerProduitsImportes(lotImportId?: string): Promise<{
    produits_supprimes: number;
    lots_supprimes: number;
  }> {
    const ds = this.dataSource ?? this.produitsRepository.manager.connection;
    return ds.transaction(async (manager) => {
      const produitRepo = manager.getRepository(Produit);
      const qrRepo = manager.getRepository(CodeQR);
      const distRepo = manager.getRepository(Distribution);
      const preuveRepo = manager.getRepository(PiecePreuve);
      const alerteRepo = manager.getRepository(AlerteAnomalie);
      const lotProduitRepo = manager.getRepository(LotProduit);
      const lotImportRepo = manager.getRepository(LotImport);

      const produits = lotImportId
        ? await produitRepo.find({ where: { lot_import_id: lotImportId } })
        : await produitRepo.find();
      const produitIds = produits.map((p) => p.id);
      const lotImportIds = [...new Set(produits.map((p) => p.lot_import_id).filter(Boolean))] as string[];
      const lotProduitIds = [...new Set(produits.map((p) => p.lot_produit_id).filter(Boolean))] as string[];

      if (produitIds.length > 0) {
        const dists = await distRepo.find({ where: { produit_id: In(produitIds) } });
        const distIds = dists.map((d) => d.id);
        if (distIds.length > 0) {
          await preuveRepo.delete({ distribution_id: In(distIds) });
          await distRepo.delete({ id: In(distIds) });
        }

        const qrs = await qrRepo.find({ where: { produit_id: In(produitIds) } });
        const qrIds = qrs.map((q) => q.id);

        await produitRepo
          .createQueryBuilder()
          .update(Produit)
          .set({ code_qr_id: () => 'NULL' })
          .where('id IN (:...produitIds)', { produitIds })
          .execute();

        if (qrIds.length > 0) {
          await alerteRepo.delete({ code_qr_id: In(qrIds) });
          await qrRepo.delete({ id: In(qrIds) });
        }

        await produitRepo.delete({ id: In(produitIds) });
      }

      for (const lpId of lotProduitIds) {
        const restants = await produitRepo.count({ where: { lot_produit_id: lpId } });
        if (restants === 0) {
          await lotProduitRepo.delete({ id: lpId });
        }
      }

      let lotsSupprimes = 0;
      for (const liId of lotImportIds) {
        const restantsProd = await produitRepo.count({ where: { lot_import_id: liId } });
        const restantsMen = await manager.getRepository(Beneficiaire).count({ where: { lot_import_id: liId } });
        if (restantsProd === 0 && restantsMen === 0) {
          const resLot = await lotImportRepo.delete({ id: liId });
          lotsSupprimes += resLot.affected ?? 0;
        }
      }

      this.cacheDolibarr.clear();

      return {
        produits_supprimes: produitIds.length,
        lots_supprimes: lotsSupprimes,
      };
    });
  }
}
