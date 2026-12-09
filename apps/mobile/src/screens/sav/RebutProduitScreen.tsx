import React, { useEffect, useMemo, useState } from 'react';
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
import { useRouter, type Href } from 'expo-router';
import {
  CameraPreuveModal,
  type PhotoPreuveItem,
} from '../../components/CameraPreuveModal';
import { useGeolocation } from '../../hooks/useGeolocation';
import { estAgentTerrainPhaos } from '../../navigation/roleRoutes';
import {
  ENTREPOT_DEFAUT_ID,
  savApi,
  type EntrepotSavItem,
} from '../../services/sav.api';
import { useAuthStore } from '../../store/auth.store';
import { compresserImages } from '../../utils/imageCompression';

export const RebutProduitScreen: React.FC = () => {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const autorise = useMemo(
    () =>
      estAgentTerrainPhaos(
        user?.role?.name,
        user?.agentType,
        user?.subRole || user?.sous_role,
      ),
    [user],
  );

  const {
    coordonnees,
    enChargement: gpsLoading,
    erreur: gpsError,
    rafraichirPosition,
  } = useGeolocation();

  const [numeroSerie, setNumeroSerie] = useState('');
  const [motif, setMotif] = useState('');
  const [entrepots, setEntrepots] = useState<EntrepotSavItem[]>([]);
  const [entrepotId, setEntrepotId] = useState<string>(ENTREPOT_DEFAUT_ID);
  const [photos, setPhotos] = useState<PhotoPreuveItem[]>([]);
  const [cameraVisible, setCameraVisible] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);

  useEffect(() => {
    if (!autorise) return;
    void savApi.listerEntrepots().then((list) => {
      setEntrepots(list);
      if (list.length > 0) {
        const def = list.find((e) => e.is_default) ?? list[0];
        setEntrepotId(def.id);
      }
    });
  }, [autorise]);

  if (!autorise) {
    return (
      <View style={styles.blockedContainer}>
        <Text style={styles.blockedTitle}>Accès restreint — Profil PHAOS</Text>
        <Text style={styles.blockedText}>
          Seul un Agent terrain simple sous profil PHAOS peut déclarer une mise
          au rebut SAV.
        </Text>
      </View>
    );
  }

  const handleSoumettre = async () => {
    setErreur(null);
    setSucces(null);

    if (!numeroSerie.trim()) {
      setErreur(
        'Veuillez scanner le QR code ou saisir le numéro de série du produit.',
      );
      return;
    }
    if (!motif.trim()) {
      setErreur('Le motif technique de mise au rebut est obligatoire.');
      return;
    }
    if (photos.length === 0) {
      setErreur(
        'Veuillez capturer au moins une photo montrant clairement la détérioration.',
      );
      return;
    }

    let position = coordonnees;
    if (!position) {
      await rafraichirPosition();
      position = coordonnees;
    }
    if (!position) {
      setErreur(
        'Position GPS introuvable. Activez la géolocalisation et réessayez.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const compressees = await compresserImages(photos);
      const res = await savApi.creerRebut({
        numero_serie: numeroSerie.trim(),
        motif: motif.trim(),
        entrepot_id: entrepotId,
        latitude: position.latitude,
        longitude: position.longitude,
        photos: compressees.map((p) => ({
          id: p.id,
          uri: p.uri,
          type_mime: p.type_mime,
        })),
      });

      const msg =
        res.message ||
        'Produit mis au rebut et bloqué définitivement avec succès.';
      setSucces(msg);
      Alert.alert('Rebut SAV enregistré', msg);
      setNumeroSerie('');
      setMotif('');
      setPhotos([]);
    } catch (err: unknown) {
      setErreur(
        err instanceof Error
          ? err.message
          : "Erreur lors de l'enregistrement de la mise au rebut.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.badge}>
        <Text style={styles.badgeText}>AGENT TERRAIN SIMPLE • SAV REBUT</Text>
      </View>
      <Text style={styles.title}>Mise au rebut SAV</Text>
      <Text style={styles.subtitle}>
        Identifiez l&apos;équipement irréparable, détaillez la nature de
        l&apos;avarie et joignez les photos de preuve.
      </Text>

      {erreur ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{erreur}</Text>
        </View>
      ) : null}

      {succes ? (
        <View style={styles.successBox}>
          <Text style={styles.successText}>{succes}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>1. Produit défectueux *</Text>
        <View style={styles.qrRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={numeroSerie}
            onChangeText={setNumeroSerie}
            placeholder="Numéro de série (ex: PT-002-000077)"
            autoCapitalize="characters"
          />
          <TouchableOpacity
            style={styles.scanBtn}
            onPress={() => router.push('/products/scan' as Href)}
          >
            <Text style={styles.scanBtnText}>Scanner QR</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          2. Motif technique de mise au rebut *
        </Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          multiline
          value={motif}
          onChangeText={setMotif}
          placeholder="Détaillez l'avarie irréparable ou le défaut de fabrication..."
        />

        {entrepots.length > 0 && (
          <>
            <Text style={styles.label}>Entrepôt concerné</Text>
            <View style={styles.chipRow}>
              {entrepots.map((e) => (
                <TouchableOpacity
                  key={e.id}
                  onPress={() => setEntrepotId(e.id)}
                  style={[
                    styles.chip,
                    entrepotId === e.id && styles.chipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      entrepotId === e.id && styles.chipTextActive,
                    ]}
                  >
                    {e.nom}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>
            3. Photos du dommage ({photos.length}) *
          </Text>
          <TouchableOpacity onPress={() => setCameraVisible(true)}>
            <Text style={styles.link}>Prendre / Choisir photo</Text>
          </TouchableOpacity>
        </View>
        {photos.length > 0 ? (
          <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
            {photos.map((p) => (
              <Image
                key={p.id}
                source={{ uri: p.uri }}
                style={styles.thumbnail}
              />
            ))}
          </ScrollView>
        ) : (
          <Text style={styles.muted}>Aucune photo ajoutée.</Text>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>4. GPS certifié (auto)</Text>
          <TouchableOpacity onPress={() => void rafraichirPosition()}>
            <Text style={styles.link}>Actualiser</Text>
          </TouchableOpacity>
        </View>
        {gpsLoading ? (
          <ActivityIndicator />
        ) : coordonnees ? (
          <Text style={styles.gpsText}>
            {coordonnees.latitude.toFixed(6)}, {coordonnees.longitude.toFixed(6)}
          </Text>
        ) : (
          <Text style={styles.errorText}>
            {gpsError || 'Signal GPS en cours d’acquisition…'}
          </Text>
        )}
      </View>

      <TouchableOpacity
        style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
        disabled={submitting}
        onPress={() => void handleSoumettre()}
      >
        {submitting ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.submitBtnText}>Valider la mise au rebut</Text>
        )}
      </TouchableOpacity>

      <CameraPreuveModal
        visible={cameraVisible}
        photos={photos}
        onChangePhotos={setPhotos}
        onClose={() => setCameraVisible(false)}
      />
    </ScrollView>
  );
};

export default RebutProduitScreen;

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, backgroundColor: '#F8FAFC', paddingBottom: 40 },
  blockedContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 10 },
  blockedTitle: { fontSize: 18, fontWeight: '700', color: '#991B1B' },
  blockedText: { fontSize: 14, color: '#475569', textAlign: 'center' },
  badge: { alignSelf: 'flex-start', backgroundColor: '#FEE2E2', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  badgeText: { color: '#991B1B', fontSize: 11, fontWeight: '700' },
  title: { fontSize: 22, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontSize: 13, color: '#475569' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#E2E8F0', gap: 8 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  label: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 4 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 14, backgroundColor: '#FFFFFF' },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  qrRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  scanBtn: { backgroundColor: '#0F172A', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 11 },
  scanBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#F8FAFC' },
  chipActive: { borderColor: '#DC2626', backgroundColor: '#FEF2F2' },
  chipText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  chipTextActive: { color: '#DC2626' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: '#DC2626', fontSize: 13, fontWeight: '600' },
  muted: { fontSize: 13, color: '#64748B', fontStyle: 'italic' },
  thumbnail: { width: 72, height: 72, borderRadius: 8 },
  gpsText: { fontSize: 13, fontWeight: '600', color: '#166534' },
  errorBox: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5', borderWidth: 1, borderRadius: 10, padding: 12 },
  errorText: { color: '#991B1B', fontSize: 13 },
  successBox: { backgroundColor: '#ECFDF5', borderColor: '#6EE7B7', borderWidth: 1, borderRadius: 10, padding: 12 },
  successText: { color: '#065F46', fontSize: 13, fontWeight: '600' },
  submitBtn: { backgroundColor: '#DC2626', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  submitBtnDisabled: { opacity: 0.45 },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
