import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import {
  expeditionsApi,
  type CommandeEnTransitMobile,
  type PhotoLivraisonPayload,
} from '../services/expeditions.api';
import { authStorage } from '../services/auth.storage';

interface MobileAuthUser {
  id?: string;
  role?: string | { name?: string };
  subRole?: string;
  sous_role?: string;
  agentType?: string;
  agent_type?: string;
}

function verifierAgentTerrainPhaos(user: MobileAuthUser | null): boolean {
  if (!user) return false;

  const roleName = String(
    typeof user.role === 'string' ? user.role : user.role?.name ?? '',
  )
    .trim()
    .toUpperCase();

  const estAgentTerrain =
    roleName === 'FIELD_AGENT' ||
    roleName === 'AGENT_TERRAIN' ||
    roleName === 'AGENT TERRAIN';

  if (!estAgentTerrain) {
    return false;
  }

  const sousRole = String(user.subRole || user.sous_role || '')
    .trim()
    .toUpperCase();
  const typeAgent = String(user.agentType || user.agent_type || '')
    .trim()
    .toUpperCase();

  return sousRole === 'PHAOS' || typeAgent === 'INTERNAL' || typeAgent === 'PHAOS';
}

export default function CommandeLivraisonScreen() {
  const router = useRouter();

  const [verificationProfilEnCours, setVerificationProfilEnCours] = useState(true);
  const [estAutorisePhaos, setEstAutorisePhaos] = useState(false);

  const [commandes, setCommandes] = useState<CommandeEnTransitMobile[]>([]);
  const [chargementCommandes, setChargementCommandes] = useState(false);
  const [commandeSelectionneeId, setCommandeSelectionneeId] = useState<string>('');

  const [coordonnees, setCoordonnees] = useState<{
    latitude: number;
    longitude: number;
    precisionGps?: number | null;
  } | null>(null);
  const [gpsEnCours, setGpsEnCours] = useState(false);
  const [erreurGps, setErreurGps] = useState('');

  const [vuePhotoCourante, setVuePhotoCourante] = useState<
    'dechargement' | 'recepisse_remise'
  >('dechargement');
  const [photos, setPhotos] = useState<PhotoLivraisonPayload[]>([]);
  const [nomReceptionnaire, setNomReceptionnaire] = useState('');
  const [referenceRecepisse, setReferenceRecepisse] = useState('');
  const [observations, setObservations] = useState('');

  const [soumissionEnCours, setSoumissionEnCours] = useState(false);
  const [erreur, setErreur] = useState('');

  useEffect(() => {
    let actif = true;
    async function chargerProfil() {
      setVerificationProfilEnCours(true);
      try {
        const storedUser = await authStorage.getUser<MobileAuthUser>();
        if (actif) {
          setEstAutorisePhaos(verifierAgentTerrainPhaos(storedUser));
        }
      } catch {
        if (actif) setEstAutorisePhaos(false);
      } finally {
        if (actif) setVerificationProfilEnCours(false);
      }
    }
    void chargerProfil();
    return () => {
      actif = false;
    };
  }, []);

  useEffect(() => {
    if (!estAutorisePhaos) return;

    let actif = true;
    async function chargerCommandes() {
      setChargementCommandes(true);
      try {
        const liste = await expeditionsApi.listerCommandesEnTransit();
        if (actif) {
          setCommandes(liste);
          if (liste.length > 0) {
            setCommandeSelectionneeId((prev) => prev || liste[0].id);
          }
        }
      } catch (e: unknown) {
        if (actif) {
          setErreur(
            (e as Error).message ||
              'Impossible de charger les commandes en cours de transit.',
          );
        }
      } finally {
        if (actif) setChargementCommandes(false);
      }
    }

    void chargerCommandes();
    return () => {
      actif = false;
    };
  }, [estAutorisePhaos]);

  useEffect(() => {
    if (!estAutorisePhaos) return;

    let actif = true;
    async function acquerirGpsArrivee() {
      setGpsEnCours(true);
      setErreurGps('');
      try {
        let { status } = await Location.getForegroundPermissionsAsync();
        if (status !== Location.PermissionStatus.GRANTED) {
          ({ status } = await Location.requestForegroundPermissionsAsync());
        }
        if (status !== Location.PermissionStatus.GRANTED) {
          throw new Error(
            "Autorisez l'accès à la géolocalisation pour certifier le point de livraison.",
          );
        }
        const position = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        if (actif) {
          setCoordonnees({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            precisionGps: position.coords.accuracy,
          });
        }
      } catch (e: unknown) {
        if (actif) {
          setErreurGps(
            (e as Error).message ||
              "Impossible d'obtenir les coordonnées GPS d'arrivée.",
          );
        }
      } finally {
        if (actif) setGpsEnCours(false);
      }
    }

    void acquerirGpsArrivee();
    return () => {
      actif = false;
    };
  }, [estAutorisePhaos]);

  async function prendrePhoto() {
    setErreur('');
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setErreur(
        "Autorisez l'accès à la caméra pour photographier le déchargement ou le récépissé.",
      );
      return;
    }

    const resultat = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.65,
    });

    if (resultat.canceled || !resultat.assets?.[0]) return;
    const asset = resultat.assets[0];
    setPhotos((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        uri: asset.uri,
        type_mime: asset.mimeType || 'image/jpeg',
        vue: vuePhotoCourante,
        legendaire:
          vuePhotoCourante === 'recepisse_remise'
            ? 'Récépissé de remise'
            : 'Déchargement site récepteur',
        date_capture: new Date().toISOString(),
      },
    ]);
  }

  async function choisirPhotos() {
    setErreur('');
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setErreur(
        "Autorisez l'accès à la galerie pour joindre les clichés de livraison.",
      );
      return;
    }

    const resultat = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      quality: 0.65,
    });

    if (resultat.canceled) return;
    const ajouts: PhotoLivraisonPayload[] = resultat.assets.map((asset, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
      uri: asset.uri,
      type_mime: asset.mimeType || 'image/jpeg',
      vue: vuePhotoCourante,
      legendaire:
        vuePhotoCourante === 'recepisse_remise'
          ? `Récépissé de remise #${idx + 1}`
          : `Déchargement #${idx + 1}`,
      date_capture: new Date().toISOString(),
    }));
    setPhotos((prev) => [...prev, ...ajouts]);
  }

  function validerAvantEnvoi(): string | null {
    if (!commandeSelectionneeId) {
      return 'Sélectionnez une commande en cours de transit à livrer.';
    }
    if (photos.length === 0) {
      return 'Ajoutez au moins une photo de déchargement ou du récépissé de remise.';
    }
    if (gpsEnCours || !coordonnees) {
      return "La position GPS d'arrivée est requise pour valider la livraison.";
    }
    return null;
  }

  async function soumettreLivraison() {
    const messageErreur = validerAvantEnvoi();
    if (messageErreur) {
      setErreur(messageErreur);
      return;
    }
    if (!coordonnees) return;

    setSoumissionEnCours(true);
    setErreur('');

    const cmd = commandes.find((c) => c.id === commandeSelectionneeId);
    const expeditionEnCours = cmd?.expeditions?.find((e) => e.statut === 'en_cours');

    try {
      const res = await expeditionsApi.declarerLivraison({
        commande_id: commandeSelectionneeId,
        expedition_id: expeditionEnCours?.id,
        latitude_arrivee: coordonnees.latitude,
        longitude_arrivee: coordonnees.longitude,
        precision_gps_arrivee: coordonnees.precisionGps ?? undefined,
        nom_receptionnaire: nomReceptionnaire || undefined,
        reference_recepisse: referenceRecepisse || undefined,
        observations: observations || undefined,
        date_capture_appareil: new Date().toISOString(),
        photos,
      });

      if (res.enAttenteSync) {
        Alert.alert(
          'Livraison enregistrée hors ligne',
          'Le dossier et les photos de livraison seront synchronisés dès le rétablissement du réseau.',
        );
      } else {
        Alert.alert(
          'Livraison déclarée',
          `La commande ${cmd?.reference_dolibarr ?? ''} a bien été marquée comme livrée et Dolibarr a été notifié.`,
        );
      }

      router.back();
    } catch (e: unknown) {
      setErreur(
        (e as Error).message ||
          'Erreur lors de la soumission de la déclaration de livraison.',
      );
    } finally {
      setSoumissionEnCours(false);
    }
  }

  if (verificationProfilEnCours) {
    return (
      <View style={styles.centeredBox}>
        <ActivityIndicator color="#0f766e" />
        <Text style={styles.helper}>Vérification du profil d&apos;intervention…</Text>
      </View>
    );
  }

  if (!estAutorisePhaos) {
    return (
      <View style={styles.centeredBox}>
        <Text style={styles.unauthorizedTitle}>Accès réservé — Agent terrain PHAOS</Text>
        <Text style={styles.helper}>
          Seul un Agent terrain sous profil d&apos;intervention PHAOS peut accéder à la
          déclaration de livraison.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Déclaration de livraison</Text>
      <Text style={styles.intro}>
        Sélectionnez la commande en transit, capturez les photos de déchargement / récépissé et
        validez la réception sur site.
      </Text>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>1. Commande en cours de transit</Text>
        {chargementCommandes ? (
          <ActivityIndicator color="#0f766e" />
        ) : commandes.length === 0 ? (
          <Text style={styles.helper}>Aucune commande en cours d&apos;expédition disponible.</Text>
        ) : (
          commandes.map((cmd) => {
            const active = cmd.id === commandeSelectionneeId;
            return (
              <Pressable
                key={cmd.id}
                onPress={() => setCommandeSelectionneeId(cmd.id)}
                style={[styles.orderItem, active && styles.orderItemActive]}
              >
                <Text style={[styles.orderRef, active && styles.orderRefActive]}>
                  {cmd.reference_dolibarr}
                </Text>
                <Text style={styles.helper}>
                  BC : {cmd.bon_commande_ref} • Tiers : {cmd.client_tiers_id}
                </Text>
              </Pressable>
            );
          })
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>2. Photos déchargement & récépissé *</Text>
        <View style={styles.segment}>
          <Pressable
            onPress={() => setVuePhotoCourante('dechargement')}
            style={[
              styles.segmentBtn,
              vuePhotoCourante === 'dechargement' && styles.segmentBtnActive,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                vuePhotoCourante === 'dechargement' && styles.segmentTextActive,
              ]}
            >
              Déchargement
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setVuePhotoCourante('recepisse_remise')}
            style={[
              styles.segmentBtn,
              vuePhotoCourante === 'recepisse_remise' && styles.segmentBtnActive,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                vuePhotoCourante === 'recepisse_remise' && styles.segmentTextActive,
              ]}
            >
              Récépissé remise
            </Text>
          </Pressable>
        </View>

        <View style={styles.rowGap}>
          <Pressable onPress={() => void prendrePhoto()} style={styles.secondaryBtn}>
            <Text style={styles.secondaryBtnText}>Caméra</Text>
          </Pressable>
          <Pressable onPress={() => void choisirPhotos()} style={styles.secondaryBtn}>
            <Text style={styles.secondaryBtnText}>Galerie</Text>
          </Pressable>
        </View>

        {photos.length === 0 ? (
          <Text style={styles.helper}>Au moins une photo justificative est requise.</Text>
        ) : (
          <ScrollView horizontal contentContainerStyle={styles.photoRow}>
            {photos.map((photo) => (
              <Pressable
                key={photo.id}
                onPress={() =>
                  setPhotos((prev) => prev.filter((item) => item.id !== photo.id))
                }
              >
                <Image source={{ uri: photo.uri }} style={styles.thumb} />
                <Text style={styles.photoCaption}>{photo.legendaire || photo.vue}</Text>
                <Text style={styles.removeText}>Retirer</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>3. Réception & coordonnées GPS d&apos;arrivée</Text>
        <Text style={styles.label}>Réceptionnaire (optionnel)</Text>
        <TextInput
          value={nomReceptionnaire}
          onChangeText={setNomReceptionnaire}
          placeholder="Nom du responsable réception"
          style={styles.input}
        />

        <Text style={styles.label}>Référence récépissé (optionnel)</Text>
        <TextInput
          value={referenceRecepisse}
          onChangeText={setReferenceRecepisse}
          placeholder="Ex. REC-2026-089"
          style={styles.input}
        />

        <Text style={styles.label}>Observations</Text>
        <TextInput
          value={observations}
          onChangeText={setObservations}
          placeholder="Remarques sur l'état du matériel reçu..."
          style={styles.input}
        />

        <Text style={styles.label}>Latitude d&apos;arrivée</Text>
        <Text style={styles.gpsText}>
          {gpsEnCours
            ? 'Acquisition GPS…'
            : coordonnees?.latitude.toFixed(6) || 'Indisponible'}
        </Text>

        <Text style={styles.label}>Longitude d&apos;arrivée</Text>
        <Text style={styles.gpsText}>
          {gpsEnCours
            ? 'Acquisition GPS…'
            : coordonnees?.longitude.toFixed(6) || 'Indisponible'}
        </Text>

        {coordonnees?.precisionGps !== null &&
        coordonnees?.precisionGps !== undefined ? (
          <Text style={styles.helper}>
            Précision estimée : ± {Math.round(coordonnees.precisionGps)} m
          </Text>
        ) : null}

        {erreurGps ? <Text style={styles.errorText}>{erreurGps}</Text> : null}
      </View>

      {erreur ? <Text style={styles.errorBox}>{erreur}</Text> : null}

      <Pressable
        onPress={() => void soumettreLivraison()}
        disabled={soumissionEnCours}
        style={[styles.submitBtn, soumissionEnCours && styles.disabled]}
      >
        {soumissionEnCours ? (
          <ActivityIndicator color="#ffffff" />
        ) : (
          <Text style={styles.submitText}>Valider la livraison</Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 36, gap: 14, backgroundColor: '#f8fafc' },
  centeredBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 8 },
  unauthorizedTitle: { fontSize: 17, fontWeight: '800', color: '#991b1b' },
  title: { fontSize: 22, fontWeight: '800', color: '#0f172a' },
  intro: { fontSize: 13, color: '#475569', lineHeight: 19 },
  section: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 14,
    gap: 8,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  orderItem: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    padding: 10,
    backgroundColor: '#ffffff',
  },
  orderItemActive: { borderColor: '#0f766e', backgroundColor: '#f0fdfa' },
  orderRef: { fontWeight: '700', fontSize: 14, color: '#0f172a' },
  orderRefActive: { color: '#0f766e' },
  segment: { flexDirection: 'row', gap: 8 },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    alignItems: 'center',
  },
  segmentBtnActive: { backgroundColor: '#0f766e', borderColor: '#0f766e' },
  segmentText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  segmentTextActive: { color: '#ffffff' },
  rowGap: { flexDirection: 'row', gap: 8, marginTop: 4 },
  secondaryBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#0f766e',
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#0f766e', fontWeight: '700', fontSize: 13 },
  photoRow: { gap: 10, paddingTop: 6 },
  thumb: { width: 80, height: 80, borderRadius: 8 },
  photoCaption: { fontSize: 11, color: '#334155', maxWidth: 84, marginTop: 2 },
  removeText: { fontSize: 11, color: '#b91c1c', fontWeight: '600' },
  label: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#ffffff',
    color: '#0f172a',
  },
  gpsText: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  helper: { fontSize: 12, color: '#64748b' },
  errorText: { fontSize: 12, color: '#b91c1c' },
  errorBox: {
    backgroundColor: '#fef2f2',
    borderColor: '#fecaca',
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    color: '#991b1b',
    fontSize: 13,
  },
  submitBtn: {
    backgroundColor: '#0f766e',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  submitText: { color: '#ffffff', fontWeight: '800', fontSize: 15 },
  disabled: { opacity: 0.6 },
});