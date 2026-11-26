import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import { AxiosError } from 'axios';

import { Produit } from '../../products/entities/produit.entity';
import {
  FicheProduitDolibarrDto,
  DolibarrCreateProduitPayload,
} from '../dto/fiche-produit-dolibarr.dto/fiche-produit-dolibarr.dto';

/**
 * Résultat retourné après l'envoi d'une fiche produit vers Dolibarr.
 */
export interface ResultatEnvoiDolibarr {
  /** Identifiant numérique retourné par l'API Dolibarr (converti en string) */
  id_dolibarr: string;
  /** Référence du produit telle qu'enregistrée dans Dolibarr */
  ref: string;
}

/**
 * DolibarrService — Tâche 3.3
 *
 * Orchestre la synchronisation des fiches descriptives produits PHAOS
 * vers l'ERP Dolibarr via son API REST.
 *
 * CONTRAINTES STRICTES :
 * - Le QR code (url_image, code brut, signature HMAC, hash) est EXCLU de tous les payloads.
 * - Les erreurs réseau sont loguées et remontées sans faire planter le flux d'import.
 * - L'identifiant Dolibarr retourné (id_dolibarr) doit être persisté sur Produit.
 */
@Injectable()
export class DolibarrService {
  private readonly logger = new Logger(DolibarrService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {}

  // ---------------------------------------------------------------------------
  // API publique
  // ---------------------------------------------------------------------------

  /**
   * Envoie la fiche descriptive d'un produit vers Dolibarr.
   *
   * - Construit le payload depuis l'entité Produit (sans QR code).
   * - Appelle POST /products de l'API Dolibarr.
   * - Retourne l'identifiant Dolibarr créé.
   *
   * @throws Error si l'API Dolibarr répond avec un statut d'erreur non récupérable.
   */
  async envoyerFicheProduit(
    produit: Produit,
  ): Promise<ResultatEnvoiDolibarr> {
    const dto = this.construireFicheDto(produit);
    const payload = this.construirePayload(dto);

    const baseUrl = this.obtenirBaseUrl();
    const apiKey = this.obtenirApiKey();
    const url = `${baseUrl}/api/index.php/products`;

    this.logger.log(
      `[Dolibarr] Envoi fiche produit : ref="${dto.ref}" → ${url}`,
    );

    try {
      const reponse = await firstValueFrom(
        this.httpService.post<{ id: number | string }>(url, payload, {
          headers: {
            'Content-Type': 'application/json',
            DOLAPIKEY: apiKey,
          },
          timeout: 15_000,
        }),
      );

      const idDolibarr = String(reponse.data?.id ?? '');

      if (!idDolibarr) {
        throw new Error(
          `[Dolibarr] Réponse inattendue (pas d'id) pour ref="${dto.ref}" — corps : ${JSON.stringify(reponse.data)}`,
        );
      }

      this.logger.log(
        `[Dolibarr] Fiche produit créée : ref="${dto.ref}", id_dolibarr="${idDolibarr}"`,
      );

      return { id_dolibarr: idDolibarr, ref: dto.ref };
    } catch (err) {
      const axiosErr = err as AxiosError;
      const statut = axiosErr.response?.status;
      const corps = axiosErr.response?.data;

      this.logger.error(
        `[Dolibarr] Échec envoi fiche produit ref="${dto.ref}" — statut HTTP ${statut ?? 'N/A'} — ${JSON.stringify(corps ?? axiosErr.message)}`,
      );

      throw new Error(
        `Dolibarr : impossible de créer le produit "${dto.ref}" (statut ${statut ?? 'réseau'}).`,
      );
    }
  }

  /**
   * Envoie plusieurs fiches produits en séquence (sans parallélisme pour limiter
   * la pression sur l'API Dolibarr). Chaque erreur individuelle est capturée et
   * remontée dans le tableau des rejets sans interrompre le lot.
   */
  async envoyerBatchFichesProduits(
    produits: Produit[],
  ): Promise<{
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

  // ---------------------------------------------------------------------------
  // Méthodes privées
  // ---------------------------------------------------------------------------

  /**
   * Construit le DTO interne (FicheProduitDolibarrDto) depuis l'entité Produit.
   * QR code EXCLU.
   */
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

  /**
   * Construit le payload Dolibarr à partir du DTO.
   * QR code EXCLU de tous les champs.
   */
  private construirePayload(
    dto: FicheProduitDolibarrDto,
  ): DolibarrCreateProduitPayload {
    const lignesNote: string[] = [];
    if (dto.categorie) lignesNote.push(`Catégorie : ${dto.categorie}`);
    if (dto.combustible) lignesNote.push(`Combustible : ${dto.combustible}`);
    if (dto.materiau) lignesNote.push(`Matériau : ${dto.materiau}`);
    if (dto.rendement !== undefined) lignesNote.push(`Rendement : ${dto.rendement}%`);
    if (dto.economie_combustible !== undefined)
      lignesNote.push(`Économie combustible : ${dto.economie_combustible}%`);
    if (dto.dimensions) lignesNote.push(`Dimensions : ${dto.dimensions}`);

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

    if (dto.categorie || dto.combustible || dto.materiau) {
      payload.array_options = {
        categorie_phaos: dto.categorie,
        combustible_phaos: dto.combustible,
        materiau_phaos: dto.materiau,
      };
    }

    return payload;
  }

  private obtenirBaseUrl(): string {
    const url =
      this.configService.get<string>('dolibarr.apiUrl') ??
      process.env.DOLIBARR_API_URL ??
      '';
    if (!url) {
      throw new Error('[Dolibarr] Variable DOLIBARR_API_URL non configurée.');
    }
    return url.replace(/\/$/, '');
  }

  private obtenirApiKey(): string {
    const key =
      this.configService.get<string>('dolibarr.apiKey') ??
      process.env.DOLAPIKEY ??
      process.env.DOLIBARR_API_KEY ??
      '';
    if (!key) {
      throw new Error('[Dolibarr] Variable DOLAPIKEY / DOLIBARR_API_KEY non configurée.');
    }
    return key;
  }
}
