import { authenticatedFetch } from './api-client';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

export interface CommandePreteItem {
  id: string;
  reference_dolibarr: string;
  bon_commande_ref: string;
  statut_commande: string;
  client_tiers_id: string;
  date_commande: string;
  produitsReserves?: Array<{
    id: string;
    produit_id: string;
    quantite_reservee: number;
    produit?: {
      id: string;
      numero_serie: string;
      modele: string;
    };
  }>;
}

export interface PhotoDepartUpload {
  id: string;
  uri: string;
  type_mime: string;
  date_capture: string;
  vue: 'chargement_camion' | 'bon_enlevement' | 'autre';
  legendaire?: string;
}

export interface DeclarerDepartPayload {
  commande_id: string;
  latitude_depart: number;
  longitude_depart: number;
  precision_gps_depart?: number | null;
  date_capture_appareil?: string;
  photos: PhotoDepartUpload[];
  notes?: string;
}

export interface ResultatDepartResponse {
  expedition: {
    id: string;
    commande_id: string;
    etape: string;
    statut: string;
    date_depart: string;
  };
  unites_en_transit: number;
  nombre_photos: number;
  horodatage_serveur: string;
}

async function extraireMessageErreur(
  res: Response,
  fallback: string,
): Promise<string> {
  try {
    const body = await res.json();
    if (Array.isArray(body?.message)) {
      return body.message.join(' | ');
    }
    if (typeof body?.message === 'string' && body.message.trim()) {
      return body.message;
    }
  } catch {
    // Ignore parse error
  }
  return fallback;
}

/**
 * Service Mobile pour le flux de début d'expédition de commande (Tâche 2.4).
 */
export const expeditionsApi = {
  async getCommandesPretesExpedition(): Promise<CommandePreteItem[]> {
    let res: Response;
    try {
      res = await authenticatedFetch(
        `${API_BASE}/api/v1/expeditions/commandes-pretes`,
        { method: 'GET' },
      );
    } catch {
      throw new Error(
        'Réseau indisponible : impossible de récupérer les commandes prêtes à expédier.',
      );
    }

    if (!res.ok) {
      throw new Error(
        await extraireMessageErreur(
          res,
          `Erreur ${res.status} lors du chargement des commandes.`,
        ),
      );
    }

    const body = await res.json();
    if (Array.isArray(body)) return body as CommandePreteItem[];
    return Array.isArray(body?.data) ? (body.data as CommandePreteItem[]) : [];
  },

  async declarerDepartExpedition(
    payload: DeclarerDepartPayload,
  ): Promise<ResultatDepartResponse> {
    if (!payload.photos || payload.photos.length === 0) {
      throw new Error(
        "Au moins une photo du chargement ou du bon d'enlèvement est obligatoire.",
      );
    }

    const formData = new FormData();
    formData.append('commande_id', payload.commande_id);
    formData.append('latitude_depart', String(payload.latitude_depart));
    formData.append('longitude_depart', String(payload.longitude_depart));

    if (
      typeof payload.precision_gps_depart === 'number' &&
      !Number.isNaN(payload.precision_gps_depart)
    ) {
      formData.append(
        'precision_gps_depart',
        String(payload.precision_gps_depart),
      );
    }

    if (payload.date_capture_appareil) {
      formData.append('date_capture_appareil', payload.date_capture_appareil);
    }

    if (payload.notes?.trim()) {
      formData.append('notes', payload.notes.trim());
    }

    const metas = payload.photos.map((p) => ({
      id: p.id,
      vue: p.vue,
      legendaire: p.legendaire,
      date_capture: p.date_capture,
    }));
    formData.append('photos_meta', JSON.stringify(metas));

    payload.photos.forEach((photo, index) => {
      formData.append('photos_chargement', {
        uri: photo.uri,
        name: `depart-${index + 1}-${photo.vue}.jpg`,
        type: photo.type_mime || 'image/jpeg',
      } as unknown as Blob);
    });

    let res: Response;
    try {
      res = await authenticatedFetch(
        `${API_BASE}/api/v1/expeditions/depart`,
        {
          method: 'POST',
          body: formData,
        },
      );
    } catch {
      throw new Error(
        "Connexion réseau perdue : vérifiez votre accès Internet avant d'envoyer le début d'expédition.",
      );
    }

    if (!res.ok) {
      throw new Error(
        await extraireMessageErreur(
          res,
          `Échec de l'enregistrement du début d'expédition (${res.status}).`,
        ),
      );
    }

    const body = await res.json();
    return (body?.data ?? body) as ResultatDepartResponse;
  },
};
