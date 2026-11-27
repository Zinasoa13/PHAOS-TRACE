import { authStorage } from './auth.storage';
import { produitsApi, type Produit } from './produits.api';
import type { PhotoPreuveItem } from '../components/CameraPreuveModal';
import { compresserImages } from '../utils/imageCompression';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

export type CanalDistribution = 'gratuit' | 'subventionne';
export type StatutPaiementDistribution = 'non_applicable' | 'en_attente' | 'paye';

export interface CreationDistribution {
  produit_id: string;
  canal: CanalDistribution;
  nom_beneficiaire: string;
  prenom_beneficiaire: string;
  piece_identite: string;
  beneficiaire: string;
  nom_projet: string;
  type_projet: string;
  responsable_financement: string;
  responsable_distributeur: string;
  region: string;
  district: string;
  commune: string;
  localite: string;
  prix?: number;
  statut_paiement: StatutPaiementDistribution;
  latitude: number;
  longitude: number;
  precision_gps?: number;
  date_capture_appareil: string;
  photos: PhotoPreuveItem[];
}

export interface ResultatCreationDistribution {
  id: string;
  message?: string;
  [cle: string]: unknown;
}

async function headersAuthentification(): Promise<Record<string, string>> {
  const token = await authStorage.getAccessToken();
  return {
    'x-channel': 'MOBILE',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export const distributionsApi = {
  async resoudreProduit(codeQrOuReference: string): Promise<Produit> {
    const code = codeQrOuReference.trim();
    if (!code) throw new Error('Scannez ou saisissez un code produit.');

    const produits = await produitsApi.rechercher(code);
    const produitExact = produits.find((produit) =>
      produit.numero_serie.toLowerCase() === code.toLowerCase() ||
      produit.codeQr?.code === code,
    );
    if (produitExact) return produitExact;
    if (produits.length === 1) return produits[0];
    if (produits.length > 1) throw new Error('Le code correspond à plusieurs produits. Scannez le QR code de nouveau.');
    throw new Error('Produit non trouvé');
  },

  async creer(donnees: CreationDistribution): Promise<ResultatCreationDistribution> {
    if (donnees.photos.length === 0) {
      throw new Error('Au moins une photo justificative est obligatoire.');
    }
    const photosCompressees = await compresserImages(donnees.photos);
    const headers = await headersAuthentification();
    const url = `${API_BASE}/api/v1/distributions`;
    const formulaire = new FormData();
    for (const [cle, valeur] of Object.entries(donnees)) {
      if (cle === 'photos' || valeur === undefined) continue;
      formulaire.append(cle, String(valeur));
    }
    photosCompressees.forEach((photo, index) => {
      formulaire.append('photos', {
        uri: photo.uri,
        name: `preuve_distribution_${Date.now()}_${index}.jpg`,
        type: photo.type_mime,
      } as any);
    });

    const reponse = await fetch(url, { method: 'POST', headers, body: formulaire });
    const resultat = await reponse.json().catch(() => ({}));
    if (!reponse.ok) {
      const message = Array.isArray(resultat.message)
        ? resultat.message.join(', ')
        : resultat.message;
      throw new Error(message || `Échec de l’enregistrement de la distribution (${reponse.status}).`);
    }
    return resultat.data ?? resultat;
  },
};
