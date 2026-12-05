import { authenticatedFetch } from './api-client';
import { PhotoPreuveItem } from '../components/CameraPreuveModal';
import { inventaireApi, EntrepotItem } from './inventaire.api';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://192.168.42.75:3000';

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

/** Payload envoyé à POST /api/v1/transfers/receive (Tâche 8.3) */
export interface RecevoirTransfertPayload {
  transfert_id: string;
  quantite_recue: number;
  produit_ids?: string[];
  codes_qr_scannes?: string[];
  latitude_reception: number;
  longitude_reception: number;
  date_reception?: string;
}

/** Transfert en transit récupéré depuis le backend */
export interface TransfertEnTransitItem {
  id: string;
  statut: string;
  quantite_expediee: number;
  date_expedition?: string;
  entrepot_source_id: string;
  entrepot_destination_id: string;
  entrepotSource?: { id: string; nom: string; libelle_lieu: string };
  entrepotDestination?: { id: string; nom: string; libelle_lieu: string };
  produits?: Array<{
    id: string;
    numero_serie: string;
    modele: string;
    reference_lot?: string;
  }>;
}

/** Résultat retourné par l'API après réception en brouillon */
export interface ResultatReceptionBrouillon {
  transfert: {
    id: string;
    statut: string;
    quantite_recue: number;
    quantite_brouillon_deduction: number;
    date_reception: string;
    photos_dechargement?: string[];
  };
  quantite_recue: number;
  quantite_brouillon_deduction: number;
  nombreProduitsScannees: number;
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

  /**
   * Tâche 8.3 — Récupère les transferts actuellement en transit (statut: en_transit).
   * Permet à l'agent de sélectionner la cargaison attendue dans son entrepôt.
   */
  async listerEnTransit(
    entrepotDestinationId?: string,
  ): Promise<TransfertEnTransitItem[]> {
    try {
      const params = new URLSearchParams();
      if (entrepotDestinationId) {
        params.set('entrepot_destination_id', entrepotDestinationId);
      }
      const response = await authenticatedFetch(
        `${API_BASE}/api/v1/transfers/in-transit?${params.toString()}`,
        { method: 'GET' },
      );
      if (response.ok) {
        const data = await response.json();
        return Array.isArray(data) ? data : data?.data || [];
      }
    } catch {
      // Tolérance réseau
    }
    return [];
  },

  /**
   * Récupère le détail d'un transfert par son identifiant.
   */
  async obtenirTransfert(id: string): Promise<TransfertEnTransitItem | null> {
    try {
      const response = await authenticatedFetch(
        `${API_BASE}/api/v1/transfers/${id}`,
        { method: 'GET' },
      );
      if (response.ok) {
        return await response.json();
      }
    } catch {
      // Tolérance réseau
    }
    return null;
  },

  /**
   * Tâche 8.3 — Déclare la réception d'un transfert (mise en état brouillon).
   *
   * Envoie en multipart :
   *  - transfert_id
   *  - quantite_recue (stockée dans quantite_brouillon_deduction)
   *  - codes_qr_scannes / produit_ids (optionnel)
   *  - latitude_reception / longitude_reception
   *  - photos_dechargement (≥ 1 obligatoire)
   */
  async recevoir(
    payload: RecevoirTransfertPayload,
    photosDechargement: PhotoPreuveItem[],
  ): Promise<ResultatReceptionBrouillon> {
    if (photosDechargement.length === 0) {
      throw new Error(
        'Au moins une photo de déchargement est obligatoire pour valider la réception.',
      );
    }

    const formData = new FormData();
    formData.append('transfert_id', payload.transfert_id);
    formData.append('quantite_recue', String(payload.quantite_recue));
    formData.append('latitude_reception', String(payload.latitude_reception));
    formData.append('longitude_reception', String(payload.longitude_reception));

    if (payload.produit_ids && payload.produit_ids.length > 0) {
      formData.append('produit_ids', JSON.stringify(payload.produit_ids));
    }
    if (payload.codes_qr_scannes && payload.codes_qr_scannes.length > 0) {
      formData.append(
        'codes_qr_scannes',
        JSON.stringify(payload.codes_qr_scannes),
      );
    }
    if (payload.date_reception) {
      formData.append('date_reception', payload.date_reception);
    }

    // Pièces photos de déchargement
    photosDechargement.forEach((photo, index) => {
      const nomFichier = `dechargement_${Date.now()}_${index}.jpg`;
      formData.append('photos_dechargement', {
        uri: photo.uri,
        name: nomFichier,
        type: photo.type_mime || 'image/jpeg',
      } as any);
    });

    const response = await authenticatedFetch(
      `${API_BASE}/api/v1/transfers/receive`,
      { method: 'POST', body: formData },
    );

    const json = await response.json().catch(() => ({}));

    if (!response.ok) {
      const message =
        (Array.isArray(json.message)
          ? json.message.join(' | ')
          : json.message) ||
        `Erreur lors de la déclaration de réception (${response.status})`;
      throw new Error(message);
    }

    return json as ResultatReceptionBrouillon;
  },
};
