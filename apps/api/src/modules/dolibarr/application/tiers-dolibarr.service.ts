import { Injectable, Logger } from '@nestjs/common';
import {
  IDolibarrGateway,
  CreateTiersDto,
  TiersDolibarr,
  DOLIBARR_GATEWAY,
} from '../domain/dolibarr-gateway.interface';
import { DolibarrApiClient } from '../infrastructure/dolibarr-api.client';

/**
 * Type de client PHAOS → mapping Dolibarr
 *
 * Dolibarr utilise :
 * - client = 1 → Client
 * - client = 2 → Prospect
 * - client = 0 → Ni client ni prospect
 * - fournisseur = 1 → Fournisseur
 * - fournisseur = 0 → Pas fournisseur
 */
const TYPE_CLIENT_MAP: Record<string, { client: number; fournisseur: number }> = {
  client: { client: 1, fournisseur: 0 },
  fournisseur: { client: 0, fournisseur: 1 },
  prospect: { client: 2, fournisseur: 0 },
  client_fournisseur: { client: 1, fournisseur: 1 },
  entreprise: { client: 1, fournisseur: 0 },
  bailleur: { client: 0, fournisseur: 0 },
};

/**
 * Service applicatif de synchronisation des tiers avec Dolibarr.
 *
 * Implémente le contrat `IDolibarrGateway` et orchestre :
 * - La recherche de tiers existants par nom (dédoublonnage)
 * - La création de nouveaux tiers si aucun doublon n'est trouvé
 * - La gestion sécurisée des erreurs (jamais de crash non géré)
 */
@Injectable()
export class TiersDolibarrService implements IDolibarrGateway {
  private readonly logger = new Logger(TiersDolibarrService.name);

  constructor(private readonly dolibarrClient: DolibarrApiClient) {}

  /**
   * Recherche des tiers par nom dans Dolibarr
   */
  async rechercherTiers(nom: string): Promise<TiersDolibarr[]> {
    this.logger.log(`Recherche de tiers Dolibarr avec le nom « ${nom} »`);

    try {
      return await this.dolibarrClient.rechercherTiers(nom);
    } catch (error: any) {
      this.logger.error(
        `Erreur lors de la recherche de tiers « ${nom} » : ${error.message}`,
      );
      return [];
    }
  }

  /**
   * Récupère un tiers par son identifiant Dolibarr
   */
  async getTiers(id: string): Promise<TiersDolibarr> {
    this.logger.log(`Récupération du tiers id=${id}`);
    return this.dolibarrClient.getTiers(id);
  }

  /**
   * Crée un nouveau tiers dans Dolibarr
   */
  async creerTiers(data: CreateTiersDto): Promise<string> {
    this.logger.log(`Création d'un tiers « ${data.name} » dans Dolibarr`);

    try {
      const id = await this.dolibarrClient.creerTiers(data);
      this.logger.log(`Tiers « ${data.name} » créé avec succès — id=${id}`);
      return id;
    } catch (error: any) {
      this.logger.error(
        `Échec de la création du tiers « ${data.name} » : ${error.message}`,
      );
      throw error;
    }
  }

  /**
   * Synchronise un tiers avec Dolibarr :
   * 1. Recherche par nom exact
   * 2. Si trouvé → retourne l'id existant
   * 3. Sinon → crée le tiers et retourne le nouvel id
   *
   * @param nom - Raison sociale du tiers
   * @param typeClient - Type : 'client', 'fournisseur', 'prospect', 'entreprise', 'bailleur', 'client_fournisseur'
   * @param details - Coordonnées et informations complémentaires (adresse, email, téléphone, etc.)
   * @returns L'identifiant du tiers Dolibarr (id_tiers)
   */
  async synchroniserTiers(
    nom: string,
    typeClient: string,
    details?: Partial<CreateTiersDto>,
  ): Promise<string> {
    this.logger.log(
      `Synchronisation du tiers « ${nom} » (type=${typeClient})`,
    );

    try {
      // Étape 1 : Rechercher un tiers existant avec le même nom
      const tiersExistants = await this.dolibarrClient.rechercherTiers(nom);

      // Chercher un match exact (insensible à la casse)
      const tiersExact = tiersExistants.find(
        (t) => t.name?.toLowerCase().trim() === nom.toLowerCase().trim(),
      );

      if (tiersExact) {
        this.logger.log(
          `Tiers « ${nom} » déjà existant dans Dolibarr — id=${tiersExact.id}`,
        );
        return tiersExact.id;
      }

      // Étape 2 : Mapper le type client vers les champs Dolibarr
      const typeMapping = TYPE_CLIENT_MAP[typeClient.toLowerCase()] || {
        client: 1,
        fournisseur: 0,
      };

      if (!TYPE_CLIENT_MAP[typeClient.toLowerCase()]) {
        this.logger.warn(
          `Type client « ${typeClient} » non reconnu — utilisation du mapping par défaut (client=1, fournisseur=0)`,
        );
      }

      // Étape 3 : Construire les données du tiers
      const tiersData: CreateTiersDto = {
        name: nom.trim(),
        client: typeMapping.client,
        fournisseur: typeMapping.fournisseur,
        // Code pays Madagascar par défaut
        country_id: details?.country_id ?? 134,
        ...details,
        // Écraser name au cas où details le contiendrait
        ...(details?.name ? {} : { name: nom.trim() }),
      };

      // Étape 4 : Créer le tiers dans Dolibarr
      const idTiers = await this.dolibarrClient.creerTiers(tiersData);

      this.logger.log(
        `Tiers « ${nom} » synchronisé avec succès — id_tiers=${idTiers}`,
      );

      return idTiers;
    } catch (error: any) {
      this.logger.error(
        `Échec de la synchronisation du tiers « ${nom} » : ${error.message}`,
      );

      // Ne pas crasher l'application — propager l'erreur de manière contrôlée
      throw new Error(
        `Impossible de synchroniser le tiers « ${nom} » avec Dolibarr : ${error.message}`,
      );
    }
  }
}
