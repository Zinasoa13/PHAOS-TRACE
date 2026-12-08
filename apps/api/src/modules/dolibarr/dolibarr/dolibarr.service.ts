import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { firstValueFrom } from 'rxjs';
import { AxiosError, AxiosResponse } from 'axios';
import { Repository } from 'typeorm';

import { Produit } from '../../products/entities/produit.entity';
import { verifierAccesProduit } from '../../products/product-access';
import { User } from '../../identity/users/entities/user.entity';
import {
  DolibarrApiClient,
  EntrepotDolibarrPayload,
  EntrepotDolibarrResultat,
  FicheProduitDolibarr,
  MouvementStockDolibarrPayload,
} from '../infrastructure/dolibarr-api.client';
import { decrireCorpsErreurDolibarr } from '../infrastructure/dolibarr-error-response';
import {
  FicheProduitDolibarrDto,
  DolibarrCreateProduitPayload,
} from '../dto/fiche-produit-dolibarr.dto/fiche-produit-dolibarr.dto';

export interface ResultatEnvoiDolibarr {
  id_dolibarr: string;
  ref: string;
}

export interface ResultatPassageExpeditionDolibarr {
  commandeId: string;
  dolibarrRef: string;
  statutCommandeDolibarr: 2;
  statutStockDolibarr: 'transit';
  synchronise: boolean;
}

export interface ResultatCommandeDelivreeDolibarr {
  commandeId: string;
  dolibarrRef: string;
  statutCommandeDolibarr: 3;
  bonLivraisonRef: string;
  bonLivraisonUrl?: string | null;
  synchronise: boolean;
}

export interface ResultatDecrementStockDolibarr {
  commandeId: string;
  dolibarrRef: string;
  bonLivraisonRef?: string | null;
  quantiteDeduite: number;
  synchronise: boolean;
}

@Injectable()
export class DolibarrService {
  private readonly logger = new Logger(DolibarrService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    @Optional()
    @InjectRepository(Produit)
    private readonly produitsRepository?: Repository<Produit>,
    @Optional()
    private readonly dolibarrApiClient?: DolibarrApiClient,
  ) {}

  /**
   * Récupère la fiche produit Dolibarr à partir d'un QR code (URL, code texte ou UUID)
   * ou d'un numéro de série, avec contrôle d'accès par organisation.
   */
  async recupererFicheProduitParCodeOuSerie(
    codeOuSerie: string,
    user?: User,
  ): Promise<{
    produit: Produit | null;
    dolibarr: FicheProduitDolibarr | null;
    statut_stock_effectif: string | null;
    stock_disponible: number | null;
    disponible: boolean;
    source_statut_stock: 'phaos' | 'dolibarr';
    source_donnees: 'dolibarr' | 'local_fallback';
    dolibarr_indisponible: boolean;
    message_information?: string;
  }> {
    const valeur = codeOuSerie?.trim();
    if (!valeur) {
      throw new BadRequestException(
        'Fournissez un QR code ou un numéro de série.',
      );
    }

    let identifiant = valeur;
    try {
      const url = new URL(valeur);
      const segments = url.pathname.split('/').filter(Boolean);
      const dernierSegment = segments[segments.length - 1];
      if (dernierSegment) identifiant = decodeURIComponent(dernierSegment);
    } catch {
      // Saisie directe (numéro de série ou code QR brut)
    }

    let produit: Produit | null = null;
    if (this.produitsRepository) {
      const estUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          valeur,
        );
      const qb = this.produitsRepository
        .createQueryBuilder('produit')
        .leftJoinAndSelect('produit.codeQr', 'codeQr')
        .leftJoinAndSelect('produit.lotProduit', 'lotProduit')
        .where('LOWER(produit.numero_serie) = LOWER(:identifiant)', {
          identifiant,
        })
        .orWhere('codeQr.code = :code', { code: valeur });
      if (estUuid) {
        qb.orWhere('codeQr.id = :id', { id: valeur }).orWhere(
          'produit.id = :id',
          { id: valeur },
        );
      }
      produit = await qb.getOne();

      if (produit && user) {
        verifierAccesProduit(user, produit.lotProduit?.id_entreprise_ref, {
          autoriserProduitNonRattache: true,
        });
      }
    }

    const idDolibarr = produit?.id_produit_dolibarr?.trim();
    const refDolibarr = produit?.numero_serie?.trim() || identifiant;

    try {
      let fiche: FicheProduitDolibarr;
      if (this.dolibarrApiClient) {
        fiche = idDolibarr
          ? await this.dolibarrApiClient.recupererFicheProduit(idDolibarr)
          : await this.dolibarrApiClient.get<FicheProduitDolibarr>(
              `/products/ref/${encodeURIComponent(refDolibarr)}`,
            );
      } else {
        const baseUrl = this.obtenirBaseUrl();
        const apiKey = this.obtenirApiKey();
        const endpoint = idDolibarr
          ? `${baseUrl}/api/index.php/products/${encodeURIComponent(idDolibarr)}`
          : `${baseUrl}/api/index.php/products/ref/${encodeURIComponent(refDolibarr)}`;
        const reponse = await firstValueFrom(
          this.httpService.get<FicheProduitDolibarr>(endpoint, {
            headers: { DOLAPIKEY: apiKey, Accept: 'application/json' },
            timeout: 10_000,
          }),
        );
        fiche = reponse.data;
      }

      return {
        produit,
        dolibarr: fiche,
        ...this.etatStockEffectif(produit, fiche),
        source_donnees: 'dolibarr',
        dolibarr_indisponible: false,
      };
    } catch (error) {
      const statut = (error as AxiosError)?.response?.status;
      if (!produit && statut === 404) {
        throw new NotFoundException(
          'Produit introuvable dans Dolibarr et dans le registre local.',
        );
      }
      if (!produit) {
        throw new NotFoundException('Produit introuvable.');
      }
      this.logger.warn(
        `[Dolibarr] Fiche indisponible pour "${refDolibarr}" : ${error instanceof Error ? error.message : String(error)}`,
      );
      return {
        produit,
        dolibarr: null,
        ...this.etatStockEffectif(produit, null),
        source_donnees: 'local_fallback',
        dolibarr_indisponible: true,
        message_information:
          'Dolibarr est momentanément indisponible. Les informations locales sont affichées.',
      };
    }
  }

  async envoyerFicheProduit(produit: Produit): Promise<ResultatEnvoiDolibarr> {
    const dto = this.construireFicheDto(produit);
    const payload = this.construirePayload(dto, produit);

    const baseUrl = this.obtenirBaseUrl();
    const apiKey = this.obtenirApiKey();
    const url = `${baseUrl}/api/index.php/products`;

    this.logger.log(
      `[Dolibarr] Envoi fiche produit : ref="${dto.ref}" → ${url}`,
    );

    let reponse: AxiosResponse<unknown>;
    try {
      reponse = await firstValueFrom(
        this.httpService.post<unknown>(url, payload, {
          headers: {
            'Content-Type': 'application/json',
            DOLAPIKEY: apiKey,
          },
          timeout: 15_000,
        }),
      );
    } catch (err) {
      const axiosErr = err as AxiosError;
      const statut = axiosErr.response?.status;
      const corps = axiosErr.response?.data;

      this.logger.error(
        `[Dolibarr] Échec envoi fiche produit ref="${dto.ref}" — statut HTTP ${statut ?? 'N/A'} — ${decrireCorpsErreurDolibarr(corps ?? axiosErr.message)}`,
      );

      throw new Error(
        `Dolibarr : impossible de créer le produit "${dto.ref}" (statut ${statut ?? 'réseau'}).`,
      );
    }

    const body = reponse.data;
    const idRecu =
      typeof body === 'object' && body !== null && 'id' in body
        ? body.id
        : body;
    const idNumerique =
      typeof idRecu === 'number'
        ? Number.isSafeInteger(idRecu) && idRecu > 0
          ? String(idRecu)
          : undefined
        : typeof idRecu === 'string' &&
            /^\d+$/.test(idRecu.trim()) &&
            Number.isSafeInteger(Number(idRecu.trim())) &&
            Number(idRecu.trim()) > 0
          ? String(Number(idRecu.trim()))
          : undefined;

    if (!idNumerique) {
      this.logger.error(
        `[Dolibarr] Réponse invalide pour la création du produit ref="${dto.ref}" — statut HTTP ${reponse.status} — corps : ${decrireCorpsErreurDolibarr(body)}`,
      );
      throw new Error(
        `Dolibarr : la création du produit "${dto.ref}" n’a pas retourné d’identifiant numérique valide.`,
      );
    }

    this.logger.log(
      `[Dolibarr] Fiche produit créée : ref="${dto.ref}", id_dolibarr="${idNumerique}"`,
    );

    return { id_dolibarr: idNumerique, ref: dto.ref };
  }

  async recupererFicheProduitParId(
    idProduitDolibarr: string,
  ): Promise<FicheProduitDolibarr> {
    const id = idProduitDolibarr.trim();
    if (!id) {
      throw new BadRequestException('Identifiant produit Dolibarr manquant.');
    }

    if (this.dolibarrApiClient) {
      return this.dolibarrApiClient.recupererFicheProduit(id);
    }

    const url = `${this.obtenirBaseUrl()}/api/index.php/products/${encodeURIComponent(id)}`;
    try {
      const response = await firstValueFrom(
        this.httpService.get<FicheProduitDolibarr>(url, {
          headers: {
            DOLAPIKEY: this.obtenirApiKey(),
            Accept: 'application/json',
          },
          timeout: 10_000,
        }),
      );
      return response.data;
    } catch (error) {
      const axiosError = error as AxiosError;
      this.logger.error(
        `[Dolibarr] Lecture de la fiche produit id="${id}" échouée — HTTP ${axiosError.response?.status ?? 'N/A'} — ${axiosError.message}`,
      );
      throw new BadGatewayException(
        `Impossible de relire la fiche produit Dolibarr "${id}".`,
      );
    }
  }

  async supprimerFicheProduit(idProduitDolibarr: string): Promise<void> {
    const id = idProduitDolibarr.trim();
    if (!id) {
      throw new BadRequestException('Identifiant produit Dolibarr manquant.');
    }

    try {
      if (this.dolibarrApiClient) {
        await this.dolibarrApiClient.delete(
          `/products/${encodeURIComponent(id)}`,
        );
      } else {
        const url = `${this.obtenirBaseUrl()}/api/index.php/products/${encodeURIComponent(id)}`;
        await firstValueFrom(
          this.httpService.delete(url, {
            headers: {
              DOLAPIKEY: this.obtenirApiKey(),
              Accept: 'application/json',
            },
            timeout: 15_000,
          }),
        );
      }

      this.logger.log(`[Dolibarr] Fiche produit supprimée : id="${id}"`);
    } catch (error) {
      const statut = (error as AxiosError).response?.status;
      if (statut === 404) {
        this.logger.warn(
          `[Dolibarr] Fiche produit id="${id}" déjà absente; suppression considérée comme effectuée.`,
        );
        return;
      }

      this.logger.error(
        `[Dolibarr] Échec suppression fiche produit id="${id}" — HTTP ${statut ?? 'N/A'} — ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new BadGatewayException(
        `Impossible de supprimer le produit Dolibarr "${id}" (HTTP ${statut ?? 'N/A'}).`,
      );
    }
  }

  async envoyerBatchFichesProduits(produits: Produit[]): Promise<{
    succes: ResultatEnvoiDolibarr[];
    echecs: { numero_serie: string; erreur: string }[];
  }> {
    const succes: ResultatEnvoiDolibarr[] = [];
    const echecs: { numero_serie: string; erreur: string }[] = [];

    for (const produit of produits) {
      try {
        const resultat = await this.envoyerFicheProduit(produit);
        succes.push(resultat);
      } catch (err) {
        echecs.push({
          numero_serie: produit.numero_serie,
          erreur: err instanceof Error ? err.message : String(err),
        });
      }
    }

    this.logger.log(
      `[Dolibarr] Batch terminé : ${succes.length} succès, ${echecs.length} échec(s).`,
    );

    return { succes, echecs };
  }

  async passerCommandeEnExpedition(
    commandeId: string,
    dolibarrRef: string,
    options?: {
      unitesEnTransit?: number;
      referencesProduits?: string[];
    },
  ): Promise<ResultatPassageExpeditionDolibarr> {
    const baseUrl = this.obtenirBaseUrl();
    const apiKey = this.obtenirApiKey();
    const encodedRef = encodeURIComponent(dolibarrRef.trim());
    const orderUrl = `${baseUrl}/api/index.php/orders/${encodedRef}`;

    this.logger.log(
      `[Dolibarr] Passage commande en expédition (statut=2) : commandeId="${commandeId}", ref="${dolibarrRef}"`,
    );

    try {
      await firstValueFrom(
        this.httpService.put(
          orderUrl,
          {
            statut: 2,
            fk_statut: 2,
            array_options: {
              statut_phaos: 'en_cours_expedition',
              unites_en_transit: options?.unitesEnTransit ?? 0,
            },
          },
          {
            headers: {
              'Content-Type': 'application/json',
              DOLAPIKEY: apiKey,
            },
            timeout: 15_000,
          },
        ),
      );

      const refsProduits = options?.referencesProduits ?? [];
      for (const refProduit of refsProduits) {
        const prodUrl = `${baseUrl}/api/index.php/products/ref/${encodeURIComponent(refProduit)}`;
        await firstValueFrom(
          this.httpService.put(
            prodUrl,
            {
              array_options: {
                statut_stock_phaos: 'transit',
                commande_expedition_ref: dolibarrRef,
              },
            },
            {
              headers: {
                'Content-Type': 'application/json',
                DOLAPIKEY: apiKey,
              },
              timeout: 15_000,
            },
          ),
        );
      }

      this.logger.log(
        `[Dolibarr] Commande "${dolibarrRef}" passée au statut 2 (expédition en cours) et ${refsProduits.length} produit(s) marqués en transit.`,
      );

      return {
        commandeId,
        dolibarrRef,
        statutCommandeDolibarr: 2,
        statutStockDolibarr: 'transit',
        synchronise: true,
      };
    } catch (err) {
      const axiosErr = err as AxiosError;
      const statut = axiosErr.response?.status;
      const corps = axiosErr.response?.data;

      this.logger.error(
        `[Dolibarr] Échec passerCommandeEnExpedition ref="${dolibarrRef}" — HTTP ${statut ?? 'N/A'} — ${decrireCorpsErreurDolibarr(corps ?? axiosErr.message)}`,
      );

      throw new Error(
        `Dolibarr : impossible de passer la commande "${dolibarrRef}" au statut 2 / transit (${statut ?? 'réseau'}).`,
      );
    }
  }

  async marquerCommandeDelivreeEtRecupererBL(
    commandeId: string,
    dolibarrRef: string,
    options?: {
      quantiteLivree?: number;
      referenceRecepisse?: string;
      nomReceptionnaire?: string;
    },
  ): Promise<ResultatCommandeDelivreeDolibarr> {
    const baseUrl = this.obtenirBaseUrl();
    const apiKey = this.obtenirApiKey();
    const encodedRef = encodeURIComponent(dolibarrRef.trim());
    const orderUrl = `${baseUrl}/api/index.php/orders/${encodedRef}`;

    this.logger.log(
      `[Dolibarr] Passage commande délivrée (statut=3) & récupération BL : commandeId="${commandeId}", ref="${dolibarrRef}"`,
    );

    try {
      await firstValueFrom(
        this.httpService.put(
          orderUrl,
          {
            statut: 3,
            fk_statut: 3,
            array_options: {
              statut_phaos: 'delivree_brouillon_stock',
              quantite_livree_phaos: options?.quantiteLivree ?? 0,
              reference_recepisse_phaos: options?.referenceRecepisse ?? null,
              receptionnaire_phaos: options?.nomReceptionnaire ?? null,
            },
          },
          {
            headers: {
              'Content-Type': 'application/json',
              DOLAPIKEY: apiKey,
            },
            timeout: 15_000,
          },
        ),
      );

      let bonLivraisonRef = `BL-${dolibarrRef.trim()}`;
      let bonLivraisonUrl: string | null = null;

      try {
        const orderDetails = await firstValueFrom(
          this.httpService.get<Record<string, unknown>>(orderUrl, {
            headers: {
              DOLAPIKEY: apiKey,
            },
            timeout: 15_000,
          }),
        );

        const data = orderDetails.data ?? {};
        const shipRes = await firstValueFrom(
          this.httpService.get<Array<Record<string, unknown>>>(
            `${baseUrl}/api/index.php/shipments`,
            {
              params: {
                sqlfilters: `(t.fk_origin_id:=:${Number(data.id) || 0})`,
                limit: 1,
              },
              headers: {
                DOLAPIKEY: apiKey,
              },
              timeout: 15_000,
            },
          ),
        );

        const bl = Array.isArray(shipRes.data) ? shipRes.data[0] : undefined;
        if (bl?.ref) {
          bonLivraisonRef = String(bl.ref);
        }
        if (bl?.id) {
          bonLivraisonUrl = `${baseUrl}/api/index.php/documents/download?modulepart=shipping&original_file=${encodeURIComponent(`${bonLivraisonRef}/${bonLivraisonRef}.pdf`)}`;
        }
      } catch {
        this.logger.warn(
          `[Dolibarr] Référence BL par défaut retenue (${bonLivraisonRef}) pour la commande "${dolibarrRef}".`,
        );
      }

      this.logger.log(
        `[Dolibarr] Commande "${dolibarrRef}" passée au statut 3 (Délivrée) — Bon de livraison : ${bonLivraisonRef}`,
      );

      return {
        commandeId,
        dolibarrRef,
        statutCommandeDolibarr: 3,
        bonLivraisonRef,
        bonLivraisonUrl,
        synchronise: true,
      };
    } catch (err) {
      const axiosErr = err as AxiosError;
      const statut = axiosErr.response?.status;
      const corps = axiosErr.response?.data;

      this.logger.error(
        `[Dolibarr] Échec marquerCommandeDelivreeEtRecupererBL ref="${dolibarrRef}" — HTTP ${statut ?? 'N/A'} — ${decrireCorpsErreurDolibarr(corps ?? axiosErr.message)}`,
      );

      throw new Error(
        `Dolibarr : impossible de passer la commande "${dolibarrRef}" au statut 3 / récupérer le BL (${statut ?? 'réseau'}).`,
      );
    }
  }

  /**
   * Tâche 2.8 — Déclenche la diminution définitive du stock dans Dolibarr
   * après validation nominale (0 anomalie) du rapprochement BL vs brouillon.
   */
  async decrementerStockDefinitif(
    commandeId: string,
    dolibarrRef: string,
    options?: {
      bonLivraisonRef?: string | null;
      quantiteDeduite?: number;
      referencesProduits?: string[];
    },
  ): Promise<ResultatDecrementStockDolibarr> {
    const baseUrl = this.obtenirBaseUrl();
    const apiKey = this.obtenirApiKey();
    const encodedRef = encodeURIComponent(dolibarrRef.trim());
    const orderUrl = `${baseUrl}/api/index.php/orders/${encodedRef}`;
    const quantiteDeduite = options?.quantiteDeduite ?? 0;

    this.logger.log(
      `[Dolibarr] Décrément définitif stock : commandeId="${commandeId}", ref="${dolibarrRef}", bl="${options?.bonLivraisonRef ?? 'N/A'}", qte=${quantiteDeduite}`,
    );

    try {
      await firstValueFrom(
        this.httpService.put(
          orderUrl,
          {
            statut: 3,
            fk_statut: 3,
            array_options: {
              statut_phaos: 'livre_stock_valide',
              bon_livraison_valide_phaos: options?.bonLivraisonRef ?? null,
              quantite_deduite_phaos: quantiteDeduite,
            },
          },
          {
            headers: {
              'Content-Type': 'application/json',
              DOLAPIKEY: apiKey,
            },
            timeout: 15_000,
          },
        ),
      );

      const refsProduits = options?.referencesProduits ?? [];
      for (const refProduit of refsProduits) {
        const prodUrl = `${baseUrl}/api/index.php/products/ref/${encodeURIComponent(refProduit)}`;
        await firstValueFrom(
          this.httpService.put(
            prodUrl,
            {
              array_options: {
                statut_stock_phaos: 'en_stock',
                quantite_en_transit_phaos: 0,
                bl_valide_phaos: options?.bonLivraisonRef ?? null,
              },
            },
            {
              headers: {
                'Content-Type': 'application/json',
                DOLAPIKEY: apiKey,
              },
              timeout: 15_000,
            },
          ),
        );
      }

      return {
        commandeId,
        dolibarrRef,
        bonLivraisonRef: options?.bonLivraisonRef ?? null,
        quantiteDeduite,
        synchronise: true,
      };
    } catch (err) {
      const axiosErr = err as AxiosError;
      const statut = axiosErr.response?.status;
      const corps = axiosErr.response?.data;

      this.logger.error(
        `[Dolibarr] Échec decrementerStockDefinitif ref="${dolibarrRef}" — HTTP ${statut ?? 'N/A'} — ${decrireCorpsErreurDolibarr(corps ?? axiosErr.message)}`,
      );

      throw new Error(
        `Dolibarr : impossible d'appliquer le décrément définitif de stock pour "${dolibarrRef}" (${statut ?? 'réseau'}).`,
      );
    }
  }

  private construireFicheDto(produit: Produit): FicheProduitDolibarrDto {
    const dto = new FicheProduitDolibarrDto();

    dto.ref = produit.numero_serie;
    dto.libelle = produit.modele;
    dto.prix = produit.prix_indicatif;
    dto.categorie = produit.categorie;
    dto.combustible = produit.combustible;
    dto.materiau = produit.materiau;
    dto.masse = produit.masse;
    dto.rendement = produit.rendement;
    dto.economie_combustible = produit.economie_combustible;
    dto.dimensions = produit.dimensions;

    return dto;
  }

  private construirePayload(
    dto: FicheProduitDolibarrDto,
    produit: Produit,
  ): DolibarrCreateProduitPayload {
    const lignesNote: string[] = [];
    if (produit.reference_lot)
      lignesNote.push(`Numéro de lot : ${produit.reference_lot}`);
    if (produit.unites !== undefined)
      lignesNote.push(`Unités : ${produit.unites}`);
    if (dto.categorie) lignesNote.push(`Catégorie : ${dto.categorie}`);
    if (dto.combustible) lignesNote.push(`Combustible : ${dto.combustible}`);
    if (dto.materiau) lignesNote.push(`Matériau : ${dto.materiau}`);
    if (dto.rendement !== undefined)
      lignesNote.push(`Rendement : ${dto.rendement}%`);
    if (dto.economie_combustible !== undefined)
      lignesNote.push(`Économie combustible : ${dto.economie_combustible}%`);
    if (dto.dimensions) lignesNote.push(`Dimensions : ${dto.dimensions}`);
    const aspects = produit.aspects_techniques;
    if (aspects) {
      const champsTechniques: Array<[keyof typeof aspects, string]> = [
        ['type_foyer', 'Type de foyer'],
        ['materiaux_utilises', 'Matériaux utilisés'],
        ['modeles_disponibles', 'Modèles disponibles'],
        ['masse_foyer', 'Masse du foyer'],
        ['dimensions_principales', 'Dimensions principales'],
        ['performance_bois_de_feu', 'Performance — bois de feu'],
        ['performance_charbon_de_bois', 'Performance — charbon de bois'],
        ['durabilite', 'Durabilité'],
        [
          'capacite_de_production_par_atelier',
          'Capacité de production par atelier',
        ],
        ['capacite_totale_de_production', 'Capacité totale de production'],
        ['capacite_de_stockage', 'Capacité de stockage'],
        ['conformite', 'Conformité'],
      ];
      for (const [champ, libelle] of champsTechniques) {
        const valeur = aspects[champ];
        if (valeur !== null && valeur !== undefined && valeur.trim() !== '') {
          lignesNote.push(`${libelle} : ${valeur}`);
        }
      }
    }

    const payload: DolibarrCreateProduitPayload = {
      ref: dto.ref,
      label: dto.libelle,
      type: 0,
      status: 1,
      status_buy: 0,
      note_public: lignesNote.length > 0 ? lignesNote.join('\n') : undefined,
    };

    if (dto.prix !== undefined) {
      payload.price = dto.prix;
    }

    if (dto.masse !== undefined) {
      payload.weight = dto.masse;
      payload.weight_units = 'kg';
    }

    payload.array_options = {
      ...(dto.categorie ? { options_categorie_phaos: dto.categorie } : {}),
      ...(dto.combustible
        ? { options_combustible_phaos: dto.combustible }
        : {}),
      ...(dto.materiau ? { options_materiau_phaos: dto.materiau } : {}),
      ...(produit.reference_lot
        ? { options_numero_lot_phaos: produit.reference_lot }
        : {}),
      ...(produit.unites !== undefined
        ? { options_unites_phaos: produit.unites }
        : {}),
    };

    return payload;
  }

  private obtenirBaseUrl(): string {
    const url = (
      this.configService.get<string>('dolibarr.apiUrl') ??
      process.env.DOLIBARR_API_URL ??
      ''
    ).trim();
    if (!url) {
      throw new Error('[Dolibarr] Variable DOLIBARR_API_URL non configurée.');
    }
    return url
      .replace(/\/+$/, '')
      .replace(/(?:\/api\/index\.php)+$/i, '')
      .replace(/\/+$/, '');
  }

  private obtenirApiKey(): string {
    const key =
      this.configService.get<string>('dolibarr.apiKey') ??
      process.env.DOLAPIKEY ??
      process.env.DOLIBARR_API_KEY ??
      '';
    if (!key) {
      throw new Error(
        '[Dolibarr] Variable DOLAPIKEY / DOLIBARR_API_KEY non configurée.',
      );
    }
    return key;
  }

  /**
   * Étape 5 — Récupère les infos entreprise/responsable depuis Dolibarr (via dolibarrTiersId)
   * et met à jour les fiches produits du lot concerné dans Dolibarr.
   */
  async rattacherEntrepriseEtResponsableAuLot(
    produits: Produit[],
    info: {
      entrepriseNom: string;
      responsableNom?: string;
      dolibarrTiersId?: string | null;
      lotCode: string;
    },
  ): Promise<{ misAJour: number; echecs: number }> {
    const dolibarrTiersId = info.dolibarrTiersId?.trim();
    if (!dolibarrTiersId) {
      throw new BadRequestException(
        'Un identifiant de tiers Dolibarr est requis pour rattacher une entreprise à un lot.',
      );
    }
    if (!this.dolibarrApiClient) {
      throw new BadGatewayException(
        'Le client Dolibarr est indisponible pour lire le tiers entreprise.',
      );
    }

    let entrepriseNom = info.entrepriseNom;
    let responsableNom = info.responsableNom || '';
    try {
      const tiers = await this.dolibarrApiClient.getTiers(dolibarrTiersId);
      if (!tiers?.name?.trim()) {
        throw new Error(`Tiers Dolibarr "${dolibarrTiersId}" sans nom.`);
      }
      entrepriseNom = tiers.name.trim();
      const opts = (
        tiers as unknown as { array_options?: Record<string, unknown> }
      )?.array_options;
      const responsableDolibarr = opts?.options_responsable_nom;
      responsableNom =
        (responsableDolibarr ? String(responsableDolibarr).trim() : '') ||
        responsableNom;
    } catch (err) {
      this.logger.error(
        `[Dolibarr] Lecture tiers id=${dolibarrTiersId} échouée : ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new BadGatewayException(
        `Impossible de récupérer l'entreprise "${dolibarrTiersId}" depuis Dolibarr.`,
      );
    }

    const baseUrl = this.obtenirBaseUrl();
    const apiKey = this.obtenirApiKey();
    let misAJour = 0;
    let echecs = 0;

    for (const produit of produits) {
      const targetUrl = produit.id_produit_dolibarr
        ? `${baseUrl}/api/index.php/products/${encodeURIComponent(produit.id_produit_dolibarr)}`
        : `${baseUrl}/api/index.php/products/ref/${encodeURIComponent(produit.numero_serie)}`;
      try {
        await firstValueFrom(
          this.httpService.put(
            targetUrl,
            {
              array_options: {
                options_entreprise_phaos: entrepriseNom,
                options_responsable_entreprise_phaos:
                  responsableNom || entrepriseNom,
                options_dolibarr_tiers_id_phaos: dolibarrTiersId,
                options_numero_lot_phaos: info.lotCode,
              },
            },
            {
              headers: {
                'Content-Type': 'application/json',
                DOLAPIKEY: apiKey,
              },
              timeout: 10_000,
            },
          ),
        );
        misAJour++;
      } catch (err) {
        echecs++;
        this.logger.warn(
          `[Dolibarr] Mise à jour entreprise/responsable échouée pour ${produit.numero_serie} : ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    if (echecs > 0) {
      throw new BadGatewayException(
        `La liaison Dolibarr du lot "${info.lotCode}" a échoué pour ${echecs} produit(s).`,
      );
    }

    return { misAJour, echecs };
  }

  /**
   * Étape 6 — Récupère la quantité de stock calculée par Dolibarr pour un produit.
   */
  async recupererStockProduit(
    idOuRefDolibarr: string,
    estId = true,
  ): Promise<number | null> {
    try {
      const baseUrl = this.obtenirBaseUrl();
      const apiKey = this.obtenirApiKey();
      const url = estId
        ? `${baseUrl}/api/index.php/products/${encodeURIComponent(idOuRefDolibarr)}`
        : `${baseUrl}/api/index.php/products/ref/${encodeURIComponent(idOuRefDolibarr)}`;
      const res = await firstValueFrom(
        this.httpService.get<{
          stock_reel?: number | string;
          array_options?: Record<string, unknown>;
        }>(url, {
          headers: { DOLAPIKEY: apiKey, Accept: 'application/json' },
          timeout: 8_000,
        }),
      );
      const stockReel = res.data?.stock_reel;
      if (
        stockReel !== undefined &&
        stockReel !== null &&
        Number.isFinite(Number(stockReel))
      ) {
        return Number(stockReel);
      }
      const unitesOpt =
        res.data?.array_options?.options_unites_phaos ??
        res.data?.array_options?.unites_phaos;
      if (
        unitesOpt !== undefined &&
        unitesOpt !== null &&
        Number.isFinite(Number(unitesOpt))
      ) {
        return Number(unitesOpt);
      }
      return null;
    } catch (error) {
      const axiosError = error as AxiosError;
      this.logger.error(
        `[Dolibarr] Lecture du stock produit "${idOuRefDolibarr}" échouée — HTTP ${axiosError.response?.status ?? 'N/A'} — ${axiosError.message}`,
      );
      throw new BadGatewayException(
        `Impossible de récupérer le stock Dolibarr du produit "${idOuRefDolibarr}".`,
      );
    }
  }

  async enregistrerDistributionProduitDolibarr(
    distributionId: string,
    produit: Pick<Produit, 'id_produit_dolibarr' | 'numero_serie' | 'unites'>,
  ): Promise<void> {
    const warehouseId = Number(
      this.configService.get<string>('dolibarr.warehouseId') ??
        process.env.DOLIBARR_WAREHOUSE_ID,
    );
    const productId = Number(produit.id_produit_dolibarr);
    const quantity = produit.unites ?? 1;
    if (!Number.isInteger(warehouseId) || warehouseId <= 0) {
      throw new Error(
        'DOLIBARR_WAREHOUSE_ID doit contenir l’identifiant numérique du dépôt Dolibarr.',
      );
    }
    if (!Number.isInteger(productId) || productId <= 0) {
      throw new Error(
        `Le produit "${produit.numero_serie}" ne possède pas d’identifiant Dolibarr valide.`,
      );
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new Error(
        `La quantité à distribuer pour "${produit.numero_serie}" est invalide.`,
      );
    }

    const movementCode = `PHAOS-DIST-${distributionId}`;
    const baseUrl = this.obtenirBaseUrl();
    const apiKey = this.obtenirApiKey();
    const movementUrl = `${baseUrl}/api/index.php/stockmovements`;
    const requestConfig = {
      headers: {
        'Content-Type': 'application/json',
        DOLAPIKEY: apiKey,
      },
      timeout: 15_000,
    };

    let mouvementExistant = false;
    try {
      const mouvements = await firstValueFrom(
        this.httpService.get<Array<Record<string, unknown>>>(movementUrl, {
          ...requestConfig,
          params: {
            sqlfilters: `(t.movementcode:=:'${movementCode}')`,
            limit: 1,
          },
        }),
      );
      mouvementExistant =
        Array.isArray(mouvements.data) && mouvements.data.length > 0;
    } catch (error) {
      if ((error as AxiosError).response?.status !== 404) {
        throw error;
      }
    }

    if (!mouvementExistant) {
      await firstValueFrom(
        this.httpService.post(
          movementUrl,
          {
            product_id: productId,
            warehouse_id: warehouseId,
            qty: -quantity,
            type: 2,
            movementcode: movementCode,
            label: `Distribution PHAOS ${produit.numero_serie}`,
          },
          requestConfig,
        ),
      );
    }

    await firstValueFrom(
      this.httpService.put(
        `${baseUrl}/api/index.php/products/${productId}`,
        {
          array_options: {
            options_statut_stock_phaos: 'distribue',
          },
        },
        requestConfig,
      ),
    );
  }

  async creerEntrepotDolibarr(
    payload: EntrepotDolibarrPayload,
  ): Promise<EntrepotDolibarrResultat> {
    if (!this.dolibarrApiClient) {
      throw new BadGatewayException(
        'Le client Dolibarr est indisponible pour créer l’entrepôt.',
      );
    }
    return this.dolibarrApiClient.creerEntrepot(payload);
  }

  async enregistrerMouvementEntrepotDolibarr(
    payload: MouvementStockDolibarrPayload,
  ): Promise<void> {
    if (!this.dolibarrApiClient) {
      throw new BadGatewayException(
        'Le client Dolibarr est indisponible pour synchroniser le stock.',
      );
    }
    await this.dolibarrApiClient.creerMouvementStock(payload);
  }

  async supprimerEntrepotDolibarr(id: string): Promise<void> {
    if (!this.dolibarrApiClient) {
      throw new BadGatewayException(
        'Le client Dolibarr est indisponible pour annuler l’entrepôt.',
      );
    }
    await this.dolibarrApiClient.supprimerEntrepot(id);
  }

  /**
   * Tâche 3.3 — Synchronise une vente validée vers Dolibarr :
   * décrémente le stock, crée la facture payée et met à jour la fiche produit.
   */
  async synchroniserVenteDolibarr(params: {
    venteId: string;
    typeVente: string;
    nomAcheteur: string;
    telephoneAcheteur: string;
    montantTotal: number;
    produits: Array<Pick<Produit, 'id' | 'id_produit_dolibarr' | 'numero_serie' | 'unites'>>;
  }): Promise<{
    stockDecremente: boolean;
    facturePayeeCree: boolean;
    factureId?: string;
    fichesMisesAJour: number;
  }> {
    const baseUrl = this.obtenirBaseUrl();
    const apiKey = this.obtenirApiKey();
    const warehouseId = Number(
      this.configService.get<string>('dolibarr.warehouseId') ??
        process.env.DOLIBARR_WAREHOUSE_ID,
    );
    const requestConfig = {
      headers: {
        'Content-Type': 'application/json',
        DOLAPIKEY: apiKey,
      },
      timeout: 15_000,
    };

    let stockDecremente = false;
    let fichesMisesAJour = 0;

    for (const produit of params.produits) {
      const productId = Number(produit.id_produit_dolibarr);
      if (!Number.isInteger(productId) || productId <= 0) continue;

      const qty = Math.max(1, produit.unites ?? 1);
      const movementCode = `PHAOS-VENTE-${params.venteId.slice(0, 8)}-${produit.id.slice(0, 8)}`;

      if (Number.isInteger(warehouseId) && warehouseId > 0) {
        await firstValueFrom(
          this.httpService.post(
            `${baseUrl}/api/index.php/stockmovements`,
            {
              product_id: productId,
              warehouse_id: warehouseId,
              qty: -qty,
              type: 2,
              movementcode: movementCode,
              label: `Vente PHAOS (${params.typeVente}) ${produit.numero_serie}`,
            },
            requestConfig,
          ),
        );
        stockDecremente = true;
      }

      await firstValueFrom(
        this.httpService.put(
          `${baseUrl}/api/index.php/products/${productId}`,
          {
            array_options: {
              options_statut_stock_phaos: 'distribue',
            },
          },
          requestConfig,
        ),
      );
      fichesMisesAJour += 1;
    }

    let facturePayeeCree = false;
    let factureId: string | undefined;
    try {
      const socid = Number(
        this.configService.get<string>('dolibarr.defaultThirdPartyId') ??
          process.env.DOLIBARR_DEFAULT_THIRDPARTY_ID ??
          1,
      );
      const invoiceRes = await firstValueFrom(
        this.httpService.post<string | number>(
          `${baseUrl}/api/index.php/invoices`,
          {
            socid: Number.isInteger(socid) && socid > 0 ? socid : 1,
            type: 0,
            paye: 1,
            statut: 2,
            ref_ext: `PHAOS-VENTE-${params.venteId}`,
            note_public: `Vente PHAOS (${params.typeVente}) — Acheteur: ${params.nomAcheteur} (${params.telephoneAcheteur}) — Total: ${params.montantTotal}`,
          },
          requestConfig,
        ),
      );
      factureId = String(invoiceRes.data ?? '');
      facturePayeeCree = true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `[Dolibarr] Facture vente ${params.venteId} non créée dans Dolibarr : ${msg}`,
      );
    }

    return {
      stockDecremente,
      facturePayeeCree,
      factureId,
      fichesMisesAJour,
    };
  }

  private etatStockEffectif(
    produit: Produit | null,
    fiche: FicheProduitDolibarr | null,
  ) {
    const options = fiche?.array_options;
    const statutExtra =
      typeof options === 'object' && options !== null
        ? options.options_statut_stock_phaos ?? options.statut_stock_phaos
        : null;
    const statutStock = produit?.statut_stock ?? (statutExtra ? String(statutExtra) : null);
    const stockDolibarr = Number(fiche?.stock_reel);

    return {
      statut_stock_effectif: statutStock,
      stock_disponible:
        statutStock === 'distribue'
          ? 0
          : Number.isFinite(stockDolibarr)
            ? stockDolibarr
            : null,
      disponible:
        statutStock !== null
          ? statutStock === 'en_stock'
          : Number.isFinite(stockDolibarr) && stockDolibarr > 0,
      source_statut_stock: produit ? ('phaos' as const) : ('dolibarr' as const),
    };
  }
}
