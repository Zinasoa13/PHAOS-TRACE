import { authenticatedFetch } from './api-client';

import { API_BASE_URL as API_BASE } from './api-base';
import { ajouterFichierAuFormulaire } from './form-data-file';

export const ENTREPOT_DEFAUT_ID = '00000000-0000-4000-8000-000000000001';

export interface EntrepotSavItem {
  id: string;
  nom: string;
  code?: string;
  is_default?: boolean;
}

export interface EntrepotEntrepriseItem {
  id: string;
  nom: string;
  code: string;
  region: string | null;
  is_default: boolean;
}

export interface EntrepriseEntrepotsItem {
  /** null pour le groupe des entrepôts sans entreprise. */
  id: string | null;
  nom: string;
  entrepots: EntrepotEntrepriseItem[];
}

export interface InfosGarantieProduit {
  produit: {
    id: string;
    numero_serie: string;
    modele: string | null;
    statut_stock: string | null;
  };
  /** null : aucune garantie activée (produit pas encore vendu / distribué). */
  garantie: {
    id: string;
    date_activation: string;
    date_expiration: string;
    statut: 'actif' | 'expiree';
    pourcentage_restant: number;
    beneficiaire?: {
      nom_chef_menage?: string | null;
      anarana_sy_fanampiny_loham_pianakaviana?: string | null;
      numero_serie?: string | null;
    } | null;
  } | null;
  /** true : produit mis au rebut, plus de suivi de garantie. */
  rebute?: boolean;
  /** true : produit retourné, garantie suspendue jusqu'à redistribution/vente. */
  retourne?: boolean;
}

export interface PhotoRetourUpload {
  id: string;
  uri: string;
  type_mime?: string;
}

export interface CreateRetourPayload {
  produit_id?: string;
  numero_serie?: string;
  motif: string;
  entrepot_id: string;
  latitude: number;
  longitude: number;
  photos: PhotoRetourUpload[];
}

export interface CreateRetourResponse {
  success: boolean;
  enAttenteSync?: boolean;
  message?: string;
  data?: unknown;
}

export interface MenageBeneficiaireOption {
  id_menage: string;
  nom_menage: string;
  produit_id?: string | null;
  numero_serie?: string | null;
}

export type TypeBeneficiaireSuivi = 'MENAGE' | 'ACHETEUR';

/** Ménage (distribution / vente agent) ou acheteur simple (vente finale revendeur). */
export interface BeneficiaireSuiviOption {
  /** Ménage : id du bénéficiaire. Acheteur : id de sa vente finale. */
  id: string;
  type: TypeBeneficiaireSuivi;
  nom: string;
  telephone: string | null;
  localite: string | null;
  produit_id: string | null;
  numero_serie: string | null;
  modele: string | null;
  origine: 'DISTRIBUTION' | 'VENTE_AGENT' | 'VENTE_REVENDEUR' | 'AUTRE';
  revendeur: string | null;
  date: string | null;
  dernier_suivi: string | null;
}

export interface PageBeneficiairesSuivi {
  items: BeneficiaireSuiviOption[];
  total: number;
  page: number;
  limit: number;
  a_suivre: boolean;
}

export type CategorieSuiviUsage = 'utilisation' | 'incident';
export type DetailUtilisationSAV =
  | 'mauvaises_pratiques'
  | 'jamais_utilise'
  | 'utilise_regulierement_partiellement';
export type DetailIncidentSAV =
  | 'casse'
  | 'defaut_fabrication'
  | 'inadaptation_marmites_locales'
  | 'poignee_desserree'
  | 'allumage_difficile';

export interface CreateUsageFollowupPayload {
  produit_id?: string;
  numero_serie?: string;
  type_beneficiaire: TypeBeneficiaireSuivi;
  /** Ménage suivi (type MENAGE). */
  menage_id?: string;
  /** Vente finale de l'acheteur suivi (type ACHETEUR). */
  vente_id?: string;
  sensibilisation_realisee: boolean;
  categorie_suivi: CategorieSuiviUsage;
  detail_utilisation?: DetailUtilisationSAV;
  detail_incident?: DetailIncidentSAV;
  satisfaction_etoiles: number;
  latitude: number;
  longitude: number;
  date_suivi?: string;
}

export const savApi = {
  /** Toutes les entreprises de la base avec leurs entrepôts (retour SAV). */
  /** Produit + garantie à partir du numéro de série (ou code QR) saisi. */
  async obtenirGarantieParNumeroSerie(
    numero: string,
  ): Promise<InfosGarantieProduit> {
    const response = await authenticatedFetch(
      `${API_BASE}/api/v1/garanties/numero-serie/${encodeURIComponent(numero.trim())}`,
      { headers: { 'x-channel': 'MOBILE' } },
    );
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(
        body.message || `Erreur vérification garantie (${response.status}).`,
      );
    }
    return (body.data ?? body) as InfosGarantieProduit;
  },

  async listerEntreprisesEntrepots(): Promise<EntrepriseEntrepotsItem[]> {
    const response = await authenticatedFetch(
      `${API_BASE}/api/v1/sav/entreprises-entrepots`,
      { headers: { 'x-channel': 'MOBILE' } },
    );
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(
        body.message ||
          `Erreur chargement des entreprises et entrepôts (${response.status}).`,
      );
    }
    const list = Array.isArray(body)
      ? body
      : Array.isArray(body.data)
        ? body.data
        : [];
    return list as EntrepriseEntrepotsItem[];
  },

  async listerEntrepots(): Promise<EntrepotSavItem[]> {
    try {
      const response = await authenticatedFetch(`${API_BASE}/api/v1/entrepots`, {
        headers: { 'x-channel': 'MOBILE' },
      });
      if (!response.ok) return [];
      const body = await response.json().catch(() => ({}));
      const list = Array.isArray(body)
        ? body
        : Array.isArray(body.data)
          ? body.data
          : [];
      return list as EntrepotSavItem[];
    } catch {
      return [];
    }
  },

  async creerRetour(payload: CreateRetourPayload): Promise<CreateRetourResponse> {
    const formData = new FormData();
    if (payload.produit_id) {
      formData.append('produit_id', payload.produit_id);
    }
    if (payload.numero_serie?.trim()) {
      formData.append('numero_serie', payload.numero_serie.trim());
    }
    formData.append('motif', payload.motif.trim());
    formData.append('entrepot_id', payload.entrepot_id);
    formData.append('latitude', String(payload.latitude));
    formData.append('longitude', String(payload.longitude));

    for (const [index, photo] of payload.photos.entries()) {
      const mime = photo.type_mime || 'image/jpeg';
      const ext = mime.includes('png') ? 'png' : 'jpg';
      await ajouterFichierAuFormulaire(formData, 'photos', {
        uri: photo.uri,
        name: `retour-${index + 1}.${ext}`,
        type: mime,
      });
    }

    try {
      const response = await authenticatedFetch(`${API_BASE}/api/v1/sav/retours`, {
        method: 'POST',
        headers: { 'x-channel': 'MOBILE' },
        body: formData,
      });

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = Array.isArray(body.message)
          ? body.message.join(' | ')
          : body.message;
        throw new Error(msg || `Erreur serveur (${response.status}).`);
      }
      return {
        success: true,
        message: body.message || 'Retour produit enregistré.',
        data: body.data,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const isNetworkError =
        msg.toLowerCase().includes('network') ||
        msg.toLowerCase().includes('fetch') ||
        msg.toLowerCase().includes('timeout');
      if (isNetworkError) {
        return {
          success: true,
          enAttenteSync: true,
          message:
            'Retour enregistré localement en attente de synchronisation réseau.',
        };
      }
      throw err;
    }
  },

  async creerRebut(payload: CreateRetourPayload): Promise<CreateRetourResponse> {
    const formData = new FormData();
    if (payload.produit_id) {
      formData.append('produit_id', payload.produit_id);
    }
    if (payload.numero_serie?.trim()) {
      formData.append('numero_serie', payload.numero_serie.trim());
    }
    formData.append('motif', payload.motif.trim());
    formData.append('entrepot_id', payload.entrepot_id);
    formData.append('latitude', String(payload.latitude));
    formData.append('longitude', String(payload.longitude));

    for (const [index, photo] of payload.photos.entries()) {
      const mime = photo.type_mime || 'image/jpeg';
      const ext = mime.includes('png') ? 'png' : 'jpg';
      await ajouterFichierAuFormulaire(formData, 'photos', {
        uri: photo.uri,
        name: `rebut-${index + 1}.${ext}`,
        type: mime,
      });
    }

    try {
      const response = await authenticatedFetch(`${API_BASE}/api/v1/sav/rebuts`, {
        method: 'POST',
        headers: { 'x-channel': 'MOBILE' },
        body: formData,
      });

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = Array.isArray(body.message)
          ? body.message.join(' | ')
          : body.message;
        throw new Error(msg || `Erreur serveur (${response.status}).`);
      }
      return {
        success: true,
        message: body.message || 'Mise au rebut enregistrée.',
        data: body.data,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const isNetworkError =
        msg.toLowerCase().includes('network') ||
        msg.toLowerCase().includes('fetch') ||
        msg.toLowerCase().includes('timeout');
      if (isNetworkError) {
        return {
          success: true,
          enAttenteSync: true,
          message:
            'Rebut enregistré localement en attente de synchronisation réseau.',
        };
      }
      throw err;
    }
  },

  /**
   * Ménages ou acheteurs dont le foyer peut être suivi, par tranches
   * (`limit` éléments par page) avec recherche côté serveur.
   */
  async listerBeneficiairesSuivi(options: {
    type: TypeBeneficiaireSuivi;
    search?: string;
    page?: number;
    limit?: number;
    signal?: AbortSignal;
  }): Promise<PageBeneficiairesSuivi> {
    const params = new URLSearchParams({
      type: options.type,
      page: String(options.page ?? 1),
      limit: String(options.limit ?? 20),
    });
    if (options.search?.trim()) params.set('search', options.search.trim());
    const response = await authenticatedFetch(
      `${API_BASE}/api/v1/sav/beneficiaires-suivi?${params.toString()}`,
      { headers: { 'x-channel': 'MOBILE' }, signal: options.signal },
    );
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(
        body.message ||
          `Erreur chargement des ${options.type === 'ACHETEUR' ? 'acheteurs' : 'ménages'} (${response.status}).`,
      );
    }
    return (body.data ?? body) as PageBeneficiairesSuivi;
  },

  async listerMenagesBeneficiaires(): Promise<MenageBeneficiaireOption[]> {
    try {
      const response = await authenticatedFetch(
        `${API_BASE}/api/v1/sav/menages-beneficiaires`,
        {
          headers: { 'x-channel': 'MOBILE' },
        },
      );
      if (!response.ok) return [];
      const body = await response.json().catch(() => ({}));
      const list = Array.isArray(body)
        ? body
        : Array.isArray(body.data)
          ? body.data
          : [];
      return list as MenageBeneficiaireOption[];
    } catch {
      return [];
    }
  },

  async creerSuiviUsage(
    payload: CreateUsageFollowupPayload,
  ): Promise<CreateRetourResponse> {
    try {
      const response = await authenticatedFetch(
        `${API_BASE}/api/v1/sav/suivi-usage`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-channel': 'MOBILE',
          },
          body: JSON.stringify(payload),
        },
      );

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = Array.isArray(body.message)
          ? body.message.join(' | ')
          : body.message;
        throw new Error(msg || `Erreur serveur (${response.status}).`);
      }
      return {
        success: true,
        message: body.message || "Suivi d'usage enregistré.",
        data: body.data,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const isNetworkError =
        msg.toLowerCase().includes('network') ||
        msg.toLowerCase().includes('fetch') ||
        msg.toLowerCase().includes('timeout');
      if (isNetworkError) {
        return {
          success: true,
          enAttenteSync: true,
          message:
            "Suivi d'usage enregistré localement en attente de synchronisation réseau.",
        };
      }
      throw err;
    }
  },
};
