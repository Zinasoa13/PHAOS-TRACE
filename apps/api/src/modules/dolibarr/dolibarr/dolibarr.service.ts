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

@Injectable()
export class DolibarrService {
  private readonly logger = new Logger(DolibarrService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {}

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

  /**
   * Tâche 2.5 — Passe une commande Dolibarr au code statut 2 (Expédition en cours)
   * et bascule les produits/unités concernés sous le statut transit côté Dolibarr.
   */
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

      // Basculer les produits/unités concernés sous le statut transit côté Dolibarr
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
        `[Dolibarr] Échec passerCommandeEnExpedition ref="${dolibarrRef}" — HTTP ${statut ?? 'N/A'} — ${JSON.stringify(corps ?? axiosErr.message)}`,
      );

      throw new Error(
        `Dolibarr : impossible de passer la commande "${dolibarrRef}" au statut 2 / transit (${statut ?? 'réseau'}).`,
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