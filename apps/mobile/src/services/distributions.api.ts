import { produitsApi, type Produit } from './produits.api';
import { authenticatedFetch } from './api-client';
import { authStorage } from './auth.storage';
import type { PhotoPreuveItem } from '../components/CameraPreuveModal';
import { compresserImages } from '../utils/imageCompression';
import NetInfo from '@react-native-community/netinfo';
import {
  envoyerDistributionDirectement,
  ErreurTransportDistribution,
  mettreEnFileDistribution,
} from './distribution-sync.service';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

export interface ProjetMobileOption {
  id: string;
  titre: string;
  nom_bailleur?: string | null;
  nom_ministere?: string | null;
  bailleur?: { id: string; name: string } | null;
  ministere?: { id: string; name: string } | null;
}

export type CanalDistribution = 'gratuit' | 'subventionne';
export type StatutPaiementDistribution = 'non_applicable' | 'en_attente' | 'paye';

export interface CreationDistribution {
  produit_id: string;
  projet_id?: string;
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
  enAttenteSync?: boolean;
  statut_sync?: 'en_attente' | 'synchronisee';
  [cle: string]: unknown;
}

export const distributionsApi = {
  async listerProjets(): Promise<ProjetMobileOption[]> {
    const token = await authStorage.getAccessToken();
    const res = await authenticatedFetch(`${API_BASE}/api/v1/projets`, {
      headers: {
        'x-channel': 'MOBILE',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!res.ok) return [];
    const body = await res.json().catch(() => ({}));
    return Array.isArray(body.data) ? (body.data as ProjetMobileOption[]) : [];
  },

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
    const soumission = { ...donnees, photos: photosCompressees };
    const reseau = await NetInfo.fetch().catch(() => null);
    if (!reseau || reseau.isConnected !== true || reseau.isInternetReachable === false) {
      const id = await mettreEnFileDistribution(soumission);
      return { id, enAttenteSync: true, statut_sync: 'en_attente', message: 'Distribution enregistrée localement, en attente de synchronisation.' };
    }
    try {
      const resultat = await envoyerDistributionDirectement(soumission);
      return { ...resultat, enAttenteSync: false, statut_sync: 'synchronisee' };
    } catch (error) {
      if (!(error instanceof ErreurTransportDistribution)) throw error;
      const id = await mettreEnFileDistribution(soumission);
      return { id, enAttenteSync: true, statut_sync: 'en_attente', message: 'Réseau interrompu : distribution enregistrée localement pour envoi ultérieur.' };
    }
  },

  async creerDistribution(donnees: CreationDistribution): Promise<ResultatCreationDistribution> {
    return this.creer(donnees);
  },
};
