import { authenticatedFetch } from './api-client';
import { PhotoPreuveItem } from '../components/CameraPreuveModal';
import { inventaireApi, EntrepotItem } from './inventaire.api';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

export type { EntrepotItem };

/** Payload envoyé à POST /api/v1/transfers/ship */
export interface ExpedierTransfertPayload {
  entrepot_source_id: string;
  entrepot_destination_id: string;
  /** Sélection individuelle de produits par UUID */
  produit_ids?: string[];
  /** Ou sélection d'un lot entier par sa référence */
  reference_lot?: string;
  latitude_expedition: number;
  longitude_expedition: number;
  date_expedition?: string;
}

/** Résultat retourné par l'API après création du transfert */
export interface ResultatExpedition {
  transfert: {
    id: string;
    statut: string;
    quantite_expediee: number;
    date_expedition: string;
    photos_chargement: string[];
    photo_bon_enlevement?: string;
  };
  nombreProduits: number;
  unites_en_transit: number;
}

/** Résumé léger d'un lot de produits pour l'écran de sélection */
export interface LotProduitItem {
  reference_lot: string;
  modele: string;
  nombreProduits: number;
  entrepot_id?: string;
}

/**
 * Service API mobile dédié aux transferts inter-entrepôts.
 * Tâche 8.2 — Déclaration de départ avec photos du chargement et GPS.
 */
export const transfersApi = {
  /**
   * Délègue au service inventaire pour la liste des entrepôts.
   * Évite de dupliquer la logique de fallback offline.
   */
  listerEntrepots(): Promise<EntrepotItem[]> {
    return inventaireApi.listerEntrepots();
  },

  /**
   * Récupère les lots disponibles à l'expédition depuis un entrepôt source.
   */
  async listerLots(entrepotSourceId?: string): Promise<LotProduitItem[]> {
    try {
      const params = new URLSearchParams();
      if (entrepotSourceId) params.set('entrepot_id', entrepotSourceId);
      params.set('statut_stock', 'en_stock');

      const response = await authenticatedFetch(
        `${API_BASE}/api/v1/products/lots?${params.toString()}`,
        { method: 'GET' },
      );
      if (response.ok) {
        const data = await response.json();
        const liste: LotProduitItem[] = Array.isArray(data)
          ? data
          : data?.data || data?.items || [];
        return liste;
      }
    } catch {
      // Tolérance réseau : retour vide si API inaccessible
    }
    return [];
  },

  /**
   * Déclare le départ d'un transfert avec les photos du chargement et les
   * coordonnées GPS.
   *
   * Envoie un formulaire multipart :
   *  - Champs texte/numériques : payload JSON sérialisé champ par champ
   *  - Fichiers « photos_chargement » : photos du chargement (≥ 1 obligatoire)
   *  - Fichier « photo_bon_enlevement » : optionnel
   */
  async expedier(
    payload: ExpedierTransfertPayload,
    photosChargement: PhotoPreuveItem[],
    photoBonEnlevement?: PhotoPreuveItem,
  ): Promise<ResultatExpedition> {
    if (photosChargement.length === 0) {
      throw new Error(
        'Au moins une photo du chargement est obligatoire pour déclarer le départ.',
      );
    }

    const formData = new FormData();

    // Champs scalaires
    formData.append('entrepot_source_id', payload.entrepot_source_id);
    formData.append('entrepot_destination_id', payload.entrepot_destination_id);
    formData.append('latitude_expedition', String(payload.latitude_expedition));
    formData.append('longitude_expedition', String(payload.longitude_expedition));

    if (payload.produit_ids && payload.produit_ids.length > 0) {
      // JSON stringify pour désérialisation côté serveur via @Transform
      formData.append('produit_ids', JSON.stringify(payload.produit_ids));
    }
    if (payload.reference_lot) {
      formData.append('reference_lot', payload.reference_lot);
    }
    if (payload.date_expedition) {
      formData.append('date_expedition', payload.date_expedition);
    }

    // Photos du chargement (champ multipart « photos_chargement »)
    photosChargement.forEach((photo, index) => {
      const nomFichier = `chargement_${Date.now()}_${index}.jpg`;
      formData.append('photos_chargement', {
        uri: photo.uri,
        name: nomFichier,
        type: photo.type_mime || 'image/jpeg',
      } as any);
    });

    // Photo du bon d'enlèvement (champ optionnel)
    if (photoBonEnlevement) {
      formData.append('photo_bon_enlevement', {
        uri: photoBonEnlevement.uri,
        name: `bon_enlevement_${Date.now()}.jpg`,
        type: photoBonEnlevement.type_mime || 'image/jpeg',
      } as any);
    }

    const response = await authenticatedFetch(
      `${API_BASE}/api/v1/transfers/ship`,
      { method: 'POST', body: formData },
    );

    const json = await response.json().catch(() => ({}));

    if (!response.ok) {
      const message =
        (Array.isArray(json.message)
          ? json.message.join(' | ')
          : json.message) ||
        `Erreur lors de la déclaration de départ (${response.status})`;
      throw new Error(message);
    }

    return json as ResultatExpedition;
  },
};
