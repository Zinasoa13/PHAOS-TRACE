import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  CameraPreuveModal,
  type PhotoPreuveItem,
} from '../components/CameraPreuveModal';
import { useGeolocation } from '../hooks/useGeolocation';
import {
  expeditionsApi,
  type ProduitDisponibleExpedition,
  type PhotoDepartUpload,
} from '../services/expeditions.api';
import { useAuthStore } from '../store/auth.store';
import { compresserImages } from '../utils/imageCompression';

type VuePhoto = 'chargement_camion' | 'bon_enlevement';

export function estAgentTerrainPhaos(user: {
  role?: { name?: string } | null;
  subRole?: string;
  sous_role?: string;
  agentType?: string;
} | null): boolean {
  if (!user) return false;
  const roleName = (user.role?.name || '').toUpperCase();
  if (roleName === 'SUPER_ADMIN' || roleName === 'SUPERADMIN') {
    return true;
  }
  if (roleName !== 'FIELD_AGENT' && roleName !== 'AGENT_TERRAIN') {
    return false;
  }
  const subRole = (user.subRole || user.sous_role || '').trim().toUpperCase();
  const agentType = (user.agentType || '').trim().toUpperCase();
  return subRole === 'PHAOS' || agentType === 'INTERNAL';
}

/**
 * Tâche 2.4 — Application Mobile : Début d'expédition par l'Agent terrain PHAOS.
 * - Accès restreint à l'Agent terrain sous profil PHAOS
 * - Sélection de la commande validée prête au départ
 * - Capture photo multi-vues (chargement du camion, bon d'enlèvement) avec compression client
 * - Coordonnées GPS certifiées via expo-location sans saisie manuelle
 */
export const CommandeExpeditionDepartScreen: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const autorise = useMemo(() => estAgentTerrainPhaos(user), [user]);

  const {
    coordonnees,
    enChargement: gpsLoading,
    erreur: gpsError,
    permissionAccordee,
    rafraichirPosition,
    demanderPermission,
  } = useGeolocation();

  const [produits, setProduits] = useState<ProduitDisponibleExpedition[]>([]);
  const [loadingProduits, setLoadingProduits] = useState<boolean>(true);
  const [selectedProduitIds, setSelectedProduitIds] = useState<string[]>([]);
  const [referenceExpedition, setReferenceExpedition] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const [photosChargement, setPhotosChargement] = useState<PhotoPreuveItem[]>(
    [],
  );
  const [photosBon, setPhotosBon] = useState<PhotoPreuveItem[]>([]);
  const [cameraVueActive, setCameraVueActive] = useState<VuePhoto | null>(null);

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const chargerProduits = useCallback(async () => {
    setLoadingProduits(true);
    setErrorMessage(null);
    try {
      const list = await expeditionsApi.listerProduitsDisponibles();
      setProduits(list);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les produits disponibles pour expédition.',
      );
    } finally {
      setLoadingProduits(false);
    }
  }, []);

  useEffect(() => {
    if (autorise) {
      void chargerProduits();
    }
  }, [autorise, chargerProduits]);

  const toggleProduit = (id: string) => {
    setSelectedProduitIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  if (!autorise) {
    return (
      <View style={styles.blockedContainer}>
        <Text style={styles.blockedTitle}>Accès restreint — Profil PHAOS</Text>
        <Text style={styles.blockedText}>
          Seul un Agent terrain intervenant sous le profil PHAOS peut déclarer
          le début d'expédition d'une commande.
        </Text>
      </View>
    );
  }

  const totalPhotos = photosChargement.length + photosBon.length;
  const peutValider =
    selectedProduitIds.length > 0 &&
    totalPhotos >= 1 &&
    Boolean(coordonnees) &&
    !submitting;

  const handleSoumettre = async () => {
    if (selectedProduitIds.length === 0) {
      Alert.alert(
        'Produits requis',
        'Veuillez sélectionner au moins un produit à expédier.',
      );
      return;
    }

    if (totalPhotos === 0) {
      Alert.alert(
        'Photo obligatoire',
        "Veuillez capturer au moins une photo du chargement ou du bon d'enlèvement.",
      );
      return;
    }

    if (!coordonnees) {
      Alert.alert(
        'GPS requis',
        'La géolocalisation GPS certifiée est en cours ou indisponible. Actualisez le signal GPS.',
      );
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const compresseesChargement = await compresserImages(photosChargement);
      const compresseesBon = await compresserImages(photosBon);

      const photosPayload: PhotoDepartUpload[] = [
        ...compresseesChargement.map((p, idx) => ({
          id: p.id,
          uri: p.uri,
          type_mime: p.type_mime,
          date_capture: p.date_capture,
          vue: 'chargement_camion' as const,
          legendaire: `Chargement camion #${idx + 1}`,
        })),
        ...compresseesBon.map((p, idx) => ({
          id: p.id,
          uri: p.uri,
          type_mime: p.type_mime,
          date_capture: p.date_capture,
          vue: 'bon_enlevement' as const,
          legendaire: `Bon d'enlèvement #${idx + 1}`,
        })),
      ];

      const res = await expeditionsApi.declarerDepartExpedition({
        reference_expedition: referenceExpedition.trim() || undefined,
        produit_ids: selectedProduitIds,
        quantite_expediee: selectedProduitIds.length,
        latitude_depart: coordonnees.latitude,
        longitude_depart: coordonnees.longitude,
        precision_gps_depart: coordonnees.precisionMetres,
        date_capture_appareil: new Date().toISOString(),
        photos: photosPayload,
        notes,
      });

      setSuccessMessage(
        `Début d'expédition validé (${res.unites_en_transit} unité(s) en transit, ${res.nombre_photos} photo(s) certifiée(s)).`,
      );
      setPhotosChargement([]);
      setPhotosBon([]);
      setNotes('');
      setReferenceExpedition('');
      setSelectedProduitIds([]);
      await chargerProduits();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Erreur lors de la validation du début d'expédition.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.badge}>
        <Text style={styles.badgeText}>AGENT TERRAIN • PROFIL PHAOS</Text>
      </View>
      <Text style={styles.title}>Début d&apos;expédition autonome</Text>
      <Text style={styles.subtitle}>
        Sélectionnez les produits à expédier, capturez les preuves photo du chargement et
        validez avec votre position GPS certifiée.
      </Text>

      {errorMessage && (
        <View accessibilityRole="alert" style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      )}

      {successMessage && (
        <View accessibilityRole="alert" style={styles.successBox}>
          <Text style={styles.successText}>{successMessage}</Text>
        </View>
      )}

      {/* 1. Sélection des produits à expédier */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>1. Produits à expédier ({selectedProduitIds.length})</Text>
          <TouchableOpacity onPress={() => void chargerProduits()}>
            <Text style={styles.link}>Actualiser</Text>
          </TouchableOpacity>
        </View>

        <TextInput
          value={referenceExpedition}
          onChangeText={setReferenceExpedition}
          placeholder="Référence expédition (optionnelle)"
          style={styles.input}
        />

        {loadingProduits ? (
          <ActivityIndicator style={{ marginVertical: 12 }} />
        ) : produits.length === 0 ? (
          <Text style={styles.emptyText}>
            Aucun produit en stock disponible pour expédition.
          </Text>
        ) : (
          <View style={{ gap: 8 }}>
            {produits.map((prod) => {
              const selected = selectedProduitIds.includes(prod.id);
              return (
                <TouchableOpacity
                  key={prod.id}
                  onPress={() => toggleProduit(prod.id)}
                  style={[
                    styles.orderItem,
                    selected && styles.orderItemSelected,
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={styles.orderRef}>{prod.numero_serie}</Text>
                    <Text style={styles.orderUnits}>{selected ? 'Sélectionné' : '1 unité'}</Text>
                  </View>
                  <Text style={styles.orderMeta}>
                    Modèle : {prod.modele} · Statut : {prod.statut_stock}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      {/* 2. Photos multi-vues obligatoires */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          2. Photos du chargement (obligatoire, min. 1)
        </Text>

        <View style={styles.photoActionsRow}>
          <TouchableOpacity
            style={styles.photoButton}
            onPress={() => setCameraVueActive('chargement_camion')}
          >
            <Text style={styles.photoButtonText}>
              + Chargement camion ({photosChargement.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.photoButtonSecondary}
            onPress={() => setCameraVueActive('bon_enlevement')}
          >
            <Text style={styles.photoButtonSecondaryText}>
              + Bon d'enlèvement ({photosBon.length})
            </Text>
          </TouchableOpacity>
        </View>

        {totalPhotos > 0 && (
          <ScrollView horizontal style={{ marginTop: 8 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[...photosChargement, ...photosBon].map((p) => (
                <Image
                  key={p.id}
                  source={{ uri: p.uri }}
                  style={styles.thumbnail}
                />
              ))}
            </View>
          </ScrollView>
        )}
      </View>

      {/* 3. Géolocalisation GPS certifiée (lecture seule) */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>
            3. Localisation GPS certifiée (automatique)
          </Text>
          <TouchableOpacity
            onPress={() =>
              void (permissionAccordee
                ? rafraichirPosition()
                : demanderPermission())
            }
          >
            <Text style={styles.link}>Rafraîchir GPS</Text>
          </TouchableOpacity>
        </View>

        {gpsLoading ? (
          <Text style={styles.gpsText}>Acquisition du signal GPS…</Text>
        ) : coordonnees ? (
          <View style={styles.gpsBox}>
            <Text style={styles.gpsText}>
              Latitude : {coordonnees.latitude.toFixed(6)}
            </Text>
            <Text style={styles.gpsText}>
              Longitude : {coordonnees.longitude.toFixed(6)}
            </Text>
            {typeof coordonnees.precisionMetres === 'number' && (
              <Text style={styles.gpsMeta}>
                Précision : ±{Math.round(coordonnees.precisionMetres)} m (saisie
                manuelle désactivée)
              </Text>
            )}
          </View>
        ) : (
          <Text style={styles.errorText}>
            {gpsError || 'Position GPS indisponible.'}
          </Text>
        )}
      </View>

      {/* 4. Observations facultatives */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>4. Observations (optionnel)</Text>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder="Immatriculation véhicule, chauffeur ou remarque..."
          multiline
          style={styles.textArea}
        />
      </View>

      <TouchableOpacity
        disabled={!peutValider}
        onPress={() => void handleSoumettre()}
        style={[styles.submitBtn, !peutValider && styles.submitBtnDisabled]}
      >
        {submitting ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.submitBtnText}>
            Valider le début d'expédition
          </Text>
        )}
      </TouchableOpacity>

      <CameraPreuveModal
        visible={cameraVueActive !== null}
        photos={
          cameraVueActive === 'bon_enlevement' ? photosBon : photosChargement
        }
        onChangePhotos={(next) => {
          if (cameraVueActive === 'bon_enlevement') {
            setPhotosBon(next);
          } else {
            setPhotosChargement(next);
          }
        }}
        onClose={() => setCameraVueActive(null)}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, backgroundColor: '#F8FAFC', paddingBottom: 40 },
  blockedContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 10 },
  blockedTitle: { fontSize: 18, fontWeight: '700', color: '#991B1B' },
  blockedText: { fontSize: 14, color: '#475569', textAlign: 'center' },
  badge: { alignSelf: 'flex-start', backgroundColor: '#FFEDD5', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  badgeText: { color: '#9A3412', fontSize: 11, fontWeight: '700' },
  title: { fontSize: 22, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontSize: 13, color: '#475569' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#E2E8F0', gap: 10 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: '#EA580C', fontSize: 12, fontWeight: '600' },
  emptyText: { fontSize: 13, color: '#64748B', fontStyle: 'italic' },
  orderItem: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 10, gap: 4 },
  orderItemSelected: { borderColor: '#EA580C', backgroundColor: '#FFF7ED' },
  orderRef: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  orderUnits: { fontSize: 12, fontWeight: '700', color: '#047857' },
  orderMeta: { fontSize: 12, color: '#475569' },
  photoActionsRow: { flexDirection: 'row', gap: 8 },
  photoButton: { flex: 1, backgroundColor: '#0F172A', borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  photoButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  photoButtonSecondary: { flex: 1, backgroundColor: '#E2E8F0', borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  photoButtonSecondaryText: { color: '#0F172A', fontSize: 12, fontWeight: '600' },
  thumbnail: { width: 72, height: 72, borderRadius: 8 },
  gpsBox: { backgroundColor: '#F0FDF4', borderRadius: 8, padding: 10, gap: 2, borderWidth: 1, borderColor: '#BBF7D0' },
  gpsText: { fontSize: 13, fontWeight: '600', color: '#166534' },
  gpsMeta: { fontSize: 11, color: '#15803D', marginTop: 2 },
  textArea: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, minHeight: 68, textAlignVertical: 'top', fontSize: 13 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13 },
  submitBtn: { backgroundColor: '#EA580C', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  submitBtnDisabled: { opacity: 0.45 },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  errorBox: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5', borderWidth: 1, borderRadius: 10, padding: 12 },
  errorText: { color: '#991B1B', fontSize: 13 },
  successBox: { backgroundColor: '#ECFDF5', borderColor: '#6EE7B7', borderWidth: 1, borderRadius: 10, padding: 12 },
  successText: { color: '#065F46', fontSize: 13, fontWeight: '600' },
});

export default CommandeExpeditionDepartScreen;
