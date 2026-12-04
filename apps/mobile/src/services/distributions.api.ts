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

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://192.168.42.41:3000';

export interface ProjetMobileOption {
  id: string;
  nom?: string;
  titre: string;
  regions?: string[];
  nom_bailleur?: string | null;
  nom_ministere?: string | null;
  bailleur?: { id: string; name: string } | null;
  ministere?: { id: string; name: string } | null;
}

export interface MenageMobileOption {
  id: string;
  nom_chef_menage: string;
  nom_complet: string;
  cin: string | null;
  telephone: string | null;
  numero_serie: string | null;
  region: string | null;
  district: string | null;
  commune: string | null;
  localite: string | null;
  adresse: string | null;
  nombre_personnes: number | null;
  nombre_adultes: number | null;
  nombre_enfants: number | null;
  projet_id: string | null;
  distribution_id: string | null;
  achat_validee: boolean;
  projet?: { id: string; titre: string } | null;
  distribution?: { id: string; nom_projet: string | null } | null;
}

export type CanalDistribution = 'gratuit' | 'subventionne';
export type StatutPaiementDistribution = 'non_applicable' | 'en_attente' | 'paye';

export interface CreationDistribution {
  produit_id: string;
  projet_id: string;
  menage_id: string;
  canal: CanalDistribution;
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
    const res = await authenticatedFetch(
      `${API_BASE}/api/v1/distributions/projets-disponibles`,
      {
        headers: {
          'x-channel': 'MOBILE',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      },
    );
    if (!res.ok) return [];
    const body = await res.json().catch(() => ({}));
    return Array.isArray(body.data)
      ? (body.data as ProjetMobileOption[]).map((projet) => ({
          ...projet,
          titre: projet.titre || projet.nom || 'Projet sans titre',
        }))
      : [];
  },

  async listerMenages(): Promise<MenageMobileOption[]> {
    const token = await authStorage.getAccessToken();
    const res = await authenticatedFetch(
      `${API_BASE}/api/v1/distributions/menages-disponibles`,
      {
        headers: {
          'x-channel': 'MOBILE',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      },
    );
    if (!res.ok) {
      throw new Error(`Impossible de charger les ménages (${res.status}).`);
    }
    const body: unknown = await res.json();
    if (
      typeof body !== 'object' ||
      body === null ||
      !('data' in body) ||
      !Array.isArray(body.data)
    ) {
      throw new Error('Réponse invalide lors du chargement des ménages.');
    }
    return body.data as MenageMobileOption[];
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
