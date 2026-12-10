import { authenticatedFetch } from './api-client';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import * as FileSystem from 'expo-file-system/legacy';
import * as Notifications from 'expo-notifications';
import { AppState } from 'react-native';
import { authStorage } from './auth.storage';
import {
  ajouterDistributionEnFile,
  compterDistributionsEnAttente,
  incrementerTentativeDistribution,
  listerDistributionsEnAttente,
  supprimerDistributionDeLaFile,
} from '../database/offline-db';
import type { CreationDistribution, ResultatCreationDistribution } from './distributions.api';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://192.168.42.75:3000';
const REPERTOIRE_FILE = `${FileSystem.documentDirectory || ''}distribution-queue/`;

export interface DistributionSyncStatus {
  enLigne: boolean | null;
  enAttente: number;
  synchronisationEnCours: boolean;
  dernierErreur?: string | null;
}

type PhotoLocale = CreationDistribution['photos'][number];
type FactureLocale = NonNullable<CreationDistribution['facture_paiement']>;
type PayloadDistribution = Omit<CreationDistribution, 'photos' | 'facture_paiement'> & {
  photos: PhotoLocale[];
  facture_paiement?: FactureLocale | null;
};
type Listener = (status: DistributionSyncStatus) => void;

const listeners = new Set<Listener>();
let etat: DistributionSyncStatus = { enLigne: null, enAttente: 0, synchronisationEnCours: false, dernierErreur: null };
let unsubscribeNetInfo: (() => void) | undefined;
let unsubscribeAppState: { remove: () => void } | undefined;
let syncTimer: ReturnType<typeof setInterval> | undefined;
let synchronisationActive = false;
let notificationDemarree = false;

export class ErreurTransportDistribution extends Error {
  constructor(message = 'Connexion réseau indisponible.') {
    super(message);
    this.name = 'ErreurTransportDistribution';
  }
}

class ErreurHttpDistribution extends Error {}

function publierEtat(patch: Partial<DistributionSyncStatus>): void {
  etat = { ...etat, ...patch };
  listeners.forEach((listener) => listener(etat));
}

export function lireStatutSynchronisation(): DistributionSyncStatus {
  return etat;
}

export function ecouterStatutSynchronisation(listener: Listener): () => void {
  listeners.add(listener);
  listener(etat);
  return () => listeners.delete(listener);
}

async function rafraichirCompteur(): Promise<number> {
  const enAttente = await compterDistributionsEnAttente();
  publierEtat({ enAttente });
  return enAttente;
}

function creerId(): string {
  return `dist-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

async function preparerRepertoire(): Promise<void> {
  if (!FileSystem.documentDirectory) throw new Error('Le stockage local du téléphone est indisponible.');
  const existe = await FileSystem.getInfoAsync(REPERTOIRE_FILE);
  if (!existe.exists) await FileSystem.makeDirectoryAsync(REPERTOIRE_FILE, { intermediates: true });
}

export async function mettreEnFileDistribution(donnees: CreationDistribution): Promise<string> {
  const id = creerId();
  await preparerRepertoire();
  const photos: PhotoLocale[] = [];
  let facturePaiement: FactureLocale | null | undefined;
  try {
    for (let index = 0; index < donnees.photos.length; index += 1) {
      const photo = donnees.photos[index];
      const extension = photo.type_mime.includes('png') ? 'png' : 'jpg';
      const destination = `${REPERTOIRE_FILE}${id}_${index}.${extension}`;
      await FileSystem.copyAsync({ from: photo.uri, to: destination });
      photos.push({ ...photo, uri: destination });
    }
    if (donnees.facture_paiement) {
      const extension = donnees.facture_paiement.type.includes('png') ? 'png' : 'jpg';
      const destination = `${REPERTOIRE_FILE}${id}_facture.${extension}`;
      await FileSystem.copyAsync({ from: donnees.facture_paiement.uri, to: destination });
      facturePaiement = { ...donnees.facture_paiement, uri: destination };
    }
    await ajouterDistributionEnFile<PayloadDistribution>(id, {
      ...donnees,
      photos,
      ...(facturePaiement ? { facture_paiement: facturePaiement } : {}),
    });
  } catch (error) {
    await Promise.all([
      ...photos.map((photo) => FileSystem.deleteAsync(photo.uri, { idempotent: true }).catch(() => undefined)),
      ...(facturePaiement
        ? [FileSystem.deleteAsync(facturePaiement.uri, { idempotent: true }).catch(() => undefined)]
        : []),
    ]);
    throw error;
  }
  await rafraichirCompteur();
  return id;
}

async function entetesAuthentification(): Promise<Record<string, string>> {
  const token = await authStorage.getAccessToken();
  return { 'x-channel': 'MOBILE', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export async function envoyerDistributionDirectement(
  donnees: CreationDistribution,
): Promise<ResultatCreationDistribution> {
  const formulaire = new FormData();
  for (const [cle, valeur] of Object.entries(donnees)) {
    if (cle === 'photos' || cle === 'facture_paiement' || valeur === undefined || valeur === null) continue;
    formulaire.append(cle, String(valeur));
  }
  donnees.photos.forEach((photo, index) => {
    formulaire.append('photos', {
      uri: photo.uri,
      name: `preuve_distribution_${Date.now()}_${index}.jpg`,
      type: photo.type_mime,
    } as any);
  });
  if (donnees.facture_paiement) {
    formulaire.append('facture_paiement', {
      uri: donnees.facture_paiement.uri,
      name: donnees.facture_paiement.name,
      type: donnees.facture_paiement.type,
    } as any);
  }

  let reponse: Response;
  try {
    reponse = await authenticatedFetch(`${API_BASE}/api/v1/distributions`, {
      method: 'POST',
      headers: await entetesAuthentification(),
      body: formulaire,
    });
  } catch {
    throw new ErreurTransportDistribution();
  }

  const resultat = await reponse.json().catch(() => ({}));
  if (!reponse.ok) {
    const message = Array.isArray(resultat.message) ? resultat.message.join(', ') : resultat.message;
    const messageHttp = reponse.status === 401
      ? 'Session expirée ou invalide. Reconnectez-vous pour synchroniser la distribution.'
      : reponse.status === 403
        ? 'Accès refusé. Vérifiez vos droits ou l’état de votre abonnement.'
        : message || `Échec de l’enregistrement (${reponse.status}).`;
    throw new ErreurHttpDistribution(messageHttp);
  }
  return (resultat.data ?? resultat) as ResultatCreationDistribution;
}

async function notifierSynchronisationTerminee(): Promise<void> {
  try {
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) {
      const demandee = await Notifications.requestPermissionsAsync();
      if (!demandee.granted) return;
    }
    await Notifications.scheduleNotificationAsync({
      content: { title: 'Synchronisation terminée', body: 'Toutes les distributions en attente ont été envoyées.' },
      trigger: null,
    });
  } catch {
    // La synchronisation ne dépend pas de la disponibilité des notifications.
  }
}

export async function synchroniserDistributions(forcer = false): Promise<void> {
  if (synchronisationActive || (!forcer && etat.enLigne !== true)) return;
  synchronisationActive = true;
  publierEtat({ synchronisationEnCours: true, dernierErreur: null });
  const avaitDesElements = etat.enAttente > 0;
  try {
    const elements = await listerDistributionsEnAttente<PayloadDistribution>();
    for (const element of elements) {
      try {
        await envoyerDistributionDirectement(element.payload);
      } catch (error) {
        await incrementerTentativeDistribution(element.id);
        if (error instanceof ErreurTransportDistribution) {
          publierEtat({ dernierErreur: `Serveur API inaccessible (${API_BASE})` });
          break;
        }
        const msg = error instanceof Error ? error.message : 'Erreur HTTP lors de la synchronisation.';
        publierEtat({ dernierErreur: msg });
        continue;
      }
      await supprimerDistributionDeLaFile(element.id);
      await Promise.all(element.payload.photos.map((photo) =>
        FileSystem.deleteAsync(photo.uri, { idempotent: true }).catch(() => undefined),
      ));
      if (element.payload.facture_paiement) {
        await FileSystem.deleteAsync(element.payload.facture_paiement.uri, { idempotent: true }).catch(() => undefined);
      }
      await rafraichirCompteur();
    }
  } finally {
    synchronisationActive = false;
    const restant = await rafraichirCompteur();
    publierEtat({ synchronisationEnCours: false });
    if (avaitDesElements && restant === 0) await notifierSynchronisationTerminee();
  }
}

function mettreAJourEtatReseau(state: NetInfoState): void {
  // isInternetReachable mesure l'accès Internet public; l'API peut rester joignable sur le LAN.
  const connecte = state.isConnected === true;
  publierEtat({ enLigne: connecte });
  if (connecte) void synchroniserDistributions();
}

export async function demarrerSynchronisationDistributions(): Promise<() => void> {
  if (!notificationDemarree) {
    notificationDemarree = true;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
  }
  await rafraichirCompteur();
  if (!unsubscribeNetInfo) {
    unsubscribeNetInfo = NetInfo.addEventListener(mettreAJourEtatReseau);
    unsubscribeAppState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void NetInfo.fetch().then(mettreAJourEtatReseau).catch(() => undefined);
    });
    const initial = await NetInfo.fetch();
    mettreAJourEtatReseau(initial);
  }
  if (!syncTimer) {
    syncTimer = setInterval(() => {
      if (etat.enAttente > 0 && !synchronisationActive) {
        void synchroniserDistributions(true);
      }
    }, 15_000);
  }
  return () => {
    unsubscribeNetInfo?.();
    unsubscribeNetInfo = undefined;
    unsubscribeAppState?.remove();
    unsubscribeAppState = undefined;
    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = undefined;
    }
  };
}
