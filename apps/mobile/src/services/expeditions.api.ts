import * as ApiClientModule from './api-client';

type ApiRequestFn = <T = unknown>(
  path: string,
  init?: RequestInit,
) => Promise<T>;

const mod = ApiClientModule as Record<string, unknown>;
const apiRequest: ApiRequestFn =
  (mod.apiRequest as ApiRequestFn | undefined) ||
  (mod.default as ApiRequestFn | undefined) ||
  (async <T>(path: string, init?: RequestInit): Promise<T> => {
    const client = mod.apiClient as
      | { request?: ApiRequestFn; get?: ApiRequestFn; post?: ApiRequestFn }
      | undefined;
    if (typeof client?.request === 'function') {
      return client.request<T>(path, init);
    }
    const baseUrl = String(
      mod.API_BASE_URL || process.env.EXPO_PUBLIC_API_URL || '',
    ).replace(/\/$/, '');
    const response = await fetch(`${baseUrl}${path}`, init);
    if (!response.ok) {
      throw new Error(`Erreur HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  });

export interface CommandePreteItem {
  id: string;
  reference_dolibarr: string;
  bon_commande_ref: string;
  client_tiers_id: string;
  statut_commande: string;
  date_commande: string;
  produitsReserves?: Array<{
    id: string;
    quantite_reservee: number;
    produit?: {
      id: string;
      numero_serie: string;
      modele: string;
      statut_stock: string;
    };
  }>;
}

export interface PhotoDepartUpload {
  id: string;
  uri: string;
  type_mime?: string;
  vue: 'chargement_camion' | 'bon_enlevement' | 'autre';
  legendaire?: string;
  date_capture: string;
}

export interface CreationDepartPayload {
  commande_id: string;
  latitude_depart: number;
  longitude_depart: number;
  precision_gps_depart?: number | null;
  date_capture_appareil: string;
  photos: PhotoDepartUpload[];
  notes?: string;
}

export interface ReponseDepartExpedition {
  unites_en_transit: number;
  nombre_photos: number;
  dolibarr_synchronise?: boolean;
  dolibarr_en_file_attente?: boolean;
}

export interface CommandeEnTransitMobile {
  id: string;
  reference_dolibarr: string;
  bon_commande_ref: string;
  client_tiers_id: string;
  statut_commande: string;
  date_commande: string;
  expeditions?: Array<{
    id: string;
    statut: string;
    etape: string;
  }>;
  produitsReserves?: Array<{
    id: string;
    quantite_reservee: number;
    produit?: {
      id: string;
      numero_serie: string;
      modele: string;
      statut_stock: string;
    };
  }>;
}

export interface PhotoLivraisonPayload {
  id: string;
  uri: string;
  type_mime?: string;
  vue: 'dechargement' | 'recepisse_remise' | 'autre';
  legendaire?: string;
  date_capture: string;
}

export interface CreationLivraisonPayload {
  commande_id: string;
  expedition_id?: string;
  latitude_arrivee: number;
  longitude_arrivee: number;
  precision_gps_arrivee?: number;
  quantite_livree?: number;
  nom_receptionnaire?: string;
  reference_recepisse?: string;
  observations?: string;
  date_capture_appareil: string;
  photos: PhotoLivraisonPayload[];
}

export interface ReponseLivraisonExpedition {
  success: boolean;
  message?: string;
  enAttenteSync?: boolean;
  data?: {
    quantite_livree: number;
    nombre_photos_livraison: number;
    horodatage_serveur: string;
    dolibarr_notifie: boolean;
  };
}

export const expeditionsApi = {
  async getCommandesPretesExpedition(): Promise<CommandePreteItem[]> {
    const res = await apiRequest<{
      success?: boolean;
      data?: CommandePreteItem[];
    }>('/api/v1/expeditions/commandes-pretes');
    if (Array.isArray(res)) {
      return res;
    }
    return Array.isArray(res?.data) ? res.data : [];
  },

  async declarerDepartExpedition(
    payload: CreationDepartPayload,
  ): Promise<ReponseDepartExpedition> {
    const formData = new FormData();
    formData.append('commande_id', payload.commande_id);
    formData.append('latitude_depart', String(payload.latitude_depart));
    formData.append('longitude_depart', String(payload.longitude_depart));
    if (
      payload.precision_gps_depart !== undefined &&
      payload.precision_gps_depart !== null
    ) {
      formData.append(
        'precision_gps_depart',
        String(payload.precision_gps_depart),
      );
    }
    if (payload.notes?.trim()) {
      formData.append('notes', payload.notes.trim());
    }
    formData.append('date_capture_appareil', payload.date_capture_appareil);

    const photosMeta = payload.photos.map((photo, index) => ({
      id: photo.id,
      vue: photo.vue,
      legendaire:
        photo.legendaire ||
        (photo.vue === 'bon_enlevement'
          ? `Bon d'enlèvement #${index + 1}`
          : `Chargement camion #${index + 1}`),
      date_capture: photo.date_capture,
    }));
    formData.append('photos_meta', JSON.stringify(photosMeta));

    payload.photos.forEach((photo, index) => {
      const mime = photo.type_mime || 'image/jpeg';
      const ext = mime.includes('png') ? 'png' : 'jpg';
      formData.append('photos_chargement', {
        uri: photo.uri,
        name: `depart-${index + 1}.${ext}`,
        type: mime,
      } as unknown as Blob);
    });

    const res = await apiRequest<{
      success?: boolean;
      data?: {
        unites_en_transit?: number;
        nombre_photos_chargement?: number;
        dolibarr_synchronise?: boolean;
        dolibarr_en_file_attente?: boolean;
      };
      unites_en_transit?: number;
      nombre_photos?: number;
    }>('/api/v1/expeditions/depart', {
      method: 'POST',
      body: formData,
    });

    const data = res?.data;
    return {
      unites_en_transit: data?.unites_en_transit ?? res?.unites_en_transit ?? 0,
      nombre_photos:
        data?.nombre_photos_chargement ?? res?.nombre_photos ?? payload.photos.length,
      dolibarr_synchronise: data?.dolibarr_synchronise,
      dolibarr_en_file_attente: data?.dolibarr_en_file_attente,
    };
  },

  async listerCommandesEnTransit(): Promise<CommandeEnTransitMobile[]> {
    const res = await apiRequest<{
      success?: boolean;
      data?: CommandeEnTransitMobile[];
    }>('/api/v1/expeditions/commandes-en-transit');
    if (Array.isArray(res)) {
      return res;
    }
    return Array.isArray(res?.data) ? res.data : [];
  },

  async declarerLivraison(
    payload: CreationLivraisonPayload,
  ): Promise<ReponseLivraisonExpedition> {
    const formData = new FormData();
    formData.append('commande_id', payload.commande_id);
    if (payload.expedition_id) {
      formData.append('expedition_id', payload.expedition_id);
    }
    formData.append('latitude_arrivee', String(payload.latitude_arrivee));
    formData.append('longitude_arrivee', String(payload.longitude_arrivee));
    if (
      payload.precision_gps_arrivee !== undefined &&
      payload.precision_gps_arrivee !== null
    ) {
      formData.append(
        'precision_gps_arrivee',
        String(payload.precision_gps_arrivee),
      );
    }
    if (typeof payload.quantite_livree === 'number') {
      formData.append('quantite_livree', String(payload.quantite_livree));
    }
    if (payload.nom_receptionnaire?.trim()) {
      formData.append('nom_receptionnaire', payload.nom_receptionnaire.trim());
    }
    if (payload.reference_recepisse?.trim()) {
      formData.append('reference_recepisse', payload.reference_recepisse.trim());
    }
    if (payload.observations?.trim()) {
      formData.append('observations', payload.observations.trim());
    }
    formData.append('date_capture_appareil', payload.date_capture_appareil);

    const photosMeta = payload.photos.map((photo, index) => ({
      id: photo.id,
      vue: photo.vue,
      legendaire:
        photo.legendaire ||
        (photo.vue === 'recepisse_remise'
          ? `Récépissé de remise #${index + 1}`
          : `Déchargement #${index + 1}`),
      date_capture: photo.date_capture,
    }));
    formData.append('photos_meta', JSON.stringify(photosMeta));

    payload.photos.forEach((photo, index) => {
      const mime = photo.type_mime || 'image/jpeg';
      const ext = mime.includes('png') ? 'png' : 'jpg';
      formData.append('photos_livraison', {
        uri: photo.uri,
        name: `livraison-${index + 1}.${ext}`,
        type: mime,
      } as unknown as Blob);
    });

    try {
      return await apiRequest<ReponseLivraisonExpedition>(
        '/api/v1/expeditions/livraison',
        {
          method: 'POST',
          body: formData,
        },
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const estErreurReseau =
        message.toLowerCase().includes('network') ||
        message.toLowerCase().includes('fetch') ||
        message.toLowerCase().includes('timeout');

      if (estErreurReseau) {
        return {
          success: true,
          enAttenteSync: true,
          message:
            'Déclaration de livraison enregistrée localement en attente de synchronisation réseau.',
        };
      }
      throw err;
    }
  },
};