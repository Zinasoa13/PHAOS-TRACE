import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  CameraPreuveModal,
  type PhotoPreuveItem,
} from '../../components/CameraPreuveModal';
import { useGeolocation } from '../../hooks/useGeolocation';
import {
  ventesApi,
  type CreateVenteRevendeurResponse,
  type MoyenPaiementVente,
} from '../../services/ventes.api';
import { compresserImages } from '../../utils/imageCompression';

const MOYENS_PAIEMENT: Array<{ value: MoyenPaiementVente; label: string }> = [
  { value: 'ESPECES', label: 'Espèces' },
  { value: 'ARGENT_MOBILE', label: 'Argent Mobile' },
  { value: 'VIREMENT', label: 'Virement' },
];

export const VenteRevendeurScreen: React.FC = () => {
  const {
    coordonnees,
    enChargement: gpsLoading,
    erreur: gpsError,
    rafraichirPosition,
  } = useGeolocation();

  const [nomAcheteur, setNomAcheteur] = useState('');
  const [telephone, setTelephone] = useState('');
  const [adresse, setAdresse] = useState('');
  const [region, setRegion] = useState('');
  const [numerosSerieText, setNumerosSerieText] = useState('');
  const [prixUnitaire, setPrixUnitaire] = useState('');
  const [moyenPaiement, setMoyenPaiement] =
    useState<MoyenPaiementVente>('ESPECES');
  const [photos, setPhotos] = useState<PhotoPreuveItem[]>([]);
  const [cameraVisible, setCameraVisible] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmation, setConfirmation] =
    useState<CreateVenteRevendeurResponse | null>(null);

  const handleSoumettre = async () => {
    setErreur(null);
    if (
      !nomAcheteur.trim() ||
      !telephone.trim() ||
      !adresse.trim() ||
      !region.trim()
    ) {
      setErreur(
        'Nom, téléphone, adresse et région du revendeur sont obligatoires.',
      );
      return;
    }
    if (photos.length === 0) {
      setErreur('Au moins une preuve photographique est obligatoire.');
      return;
    }
    if (!coordonnees) {
      setErreur('La position GPS est requise. Actualisez le signal GPS.');
      return;
    }
    const prix = Number(prixUnitaire.replace(',', '.'));
    if (!Number.isFinite(prix) || prix < 0) {
      setErreur('Veuillez saisir un prix unitaire valide.');
      return;
    }

    const numerosSerie = numerosSerieText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    setSubmitting(true);
    try {
      const compressees = await compresserImages(photos);
      const res = await ventesApi.creerVenteRevendeur({
        nom_acheteur: nomAcheteur.trim(),
        telephone_acheteur: telephone.trim(),
        adresse_village_fokontany: adresse.trim(),
        region: region.trim(),
        numeros_serie: numerosSerie.length > 0 ? numerosSerie : undefined,
        prix_unitaire: prix,
        moyen_paiement: moyenPaiement,
        latitude: coordonnees.latitude,
        longitude: coordonnees.longitude,
        photos_urls: compressees.map((p) => p.uri),
      });

      setConfirmation(res);
      setNomAcheteur('');
      setTelephone('');
      setAdresse('');
      setRegion('');
      setNumerosSerieText('');
      setPrixUnitaire('');
      setPhotos([]);
    } catch (err: unknown) {
      setErreur(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la validation de la vente revendeur.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePartagerIdentifiants = async () => {
    if (!confirmation?.code_pin_genere) return;
    const message = `PHAOS TRACE — Identifiants Revendeur\nIdentifiant : ${confirmation.identifiant_telephone}\nCode PIN : ${confirmation.code_pin_genere}`;
    try {
      await Share.share({ message });
    } catch {
      Alert.alert('Identifiants Revendeur', message);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Vente à revendeur</Text>
      <Text style={styles.subtitle}>
        Enregistrez la vente, les produits et preuves. Un compte Revendeur avec
        code PIN sera créé automatiquement à la validation.
      </Text>

      {erreur ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{erreur}</Text>
        </View>
      ) : null}

      {confirmation ? (
        <View style={styles.pinBox}>
          <Text style={styles.pinTitle}>Vente revendeur validée</Text>
          <Text style={styles.pinSubtitle}>
            Identifiant : {confirmation.identifiant_telephone}
          </Text>
          {confirmation.code_pin_genere ? (
            <>
              <Text style={styles.pinCodeLabel}>Code PIN généré :</Text>
              <Text style={styles.pinCode}>{confirmation.code_pin_genere}</Text>
              <TouchableOpacity
                style={styles.shareBtn}
                onPress={() => void handlePartagerIdentifiants()}
              >
                <Text style={styles.shareBtnText}>
                  Copier / Partager les identifiants
                </Text>
              </TouchableOpacity>
            </>
          ) : (
            <Text style={styles.pinSubtitle}>
              Vente rattachée au compte revendeur existant.
            </Text>
          )}
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>1. Informations du revendeur</Text>
        <Text style={styles.label}>Nom du revendeur *</Text>
        <TextInput
          style={styles.input}
          value={nomAcheteur}
          onChangeText={setNomAcheteur}
          placeholder="ex: Rakoto Jean"
        />

        <Text style={styles.label}>Numéro de téléphone *</Text>
        <TextInput
          style={styles.input}
          keyboardType="phone-pad"
          value={telephone}
          onChangeText={setTelephone}
          placeholder="0341234567"
        />

        <Text style={styles.label}>Adresse / Village / Fokontany *</Text>
        <TextInput
          style={styles.input}
          value={adresse}
          onChangeText={setAdresse}
          placeholder="Fokontany / Village"
        />
        <Text style={styles.label}>Région *</Text>
        <TextInput
          style={styles.input}
          value={region}
          onChangeText={setRegion}
          placeholder="ex: Analamanga"
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>2. Produits & Paiement</Text>
        <Text style={styles.label}>
          Numéros de série des foyers (séparés par virgule ou retour à la ligne)
        </Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          multiline
          value={numerosSerieText}
          onChangeText={setNumerosSerieText}
          placeholder="ex: PT-002-000077, PT-002-000078"
        />

        <Text style={styles.label}>Prix unitaire (Ar) *</Text>
        <TextInput
          style={styles.input}
          keyboardType="numeric"
          value={prixUnitaire}
          onChangeText={setPrixUnitaire}
          placeholder="ex: 45000"
        />

        <Text style={styles.label}>Moyen de paiement</Text>
        <View style={styles.chipRow}>
          {MOYENS_PAIEMENT.map((m) => (
            <TouchableOpacity
              key={m.value}
              onPress={() => setMoyenPaiement(m.value)}
              style={[
                styles.chip,
                moyenPaiement === m.value && styles.chipActive,
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  moyenPaiement === m.value && styles.chipTextActive,
                ]}
              >
                {m.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>
            3. Preuves photo ({photos.length}) *
          </Text>
          <TouchableOpacity onPress={() => setCameraVisible(true)}>
            <Text style={styles.link}>Prendre une photo</Text>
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
          <Text style={styles.muted}>Aucune photo capturée.</Text>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>4. Position GPS</Text>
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
            {gpsError || 'Position GPS indisponible'}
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
          <Text style={styles.submitBtnText}>Valider la vente à revendeur</Text>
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

export default VenteRevendeurScreen;

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, backgroundColor: '#F8FAFC', paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontSize: 13, color: '#475569' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#E2E8F0', gap: 8 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  label: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 4 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 14, backgroundColor: '#FFFFFF' },
  textArea: { minHeight: 68, textAlignVertical: 'top' },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#F8FAFC' },
  chipActive: { borderColor: '#EA580C', backgroundColor: '#FFF7ED' },
  chipText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  chipTextActive: { color: '#EA580C' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: '#EA580C', fontSize: 13, fontWeight: '600' },
  muted: { fontSize: 13, color: '#64748B', fontStyle: 'italic' },
  thumbnail: { width: 72, height: 72, borderRadius: 8 },
  gpsText: { fontSize: 13, fontWeight: '600', color: '#166534' },
  errorBox: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5', borderWidth: 1, borderRadius: 10, padding: 12 },
  errorText: { color: '#991B1B', fontSize: 13 },
  pinBox: { backgroundColor: '#ECFDF5', borderColor: '#6EE7B7', borderWidth: 1, borderRadius: 12, padding: 16, gap: 6 },
  pinTitle: { fontSize: 16, fontWeight: '700', color: '#065F46' },
  pinSubtitle: { fontSize: 13, color: '#047857' },
  pinCodeLabel: { fontSize: 12, color: '#065F46', marginTop: 4 },
  pinCode: { fontSize: 28, fontWeight: '800', letterSpacing: 4, color: '#064E3B' },
  shareBtn: { marginTop: 8, backgroundColor: '#047857', borderRadius: 8, paddingVertical: 10, alignItems: 'center' },
  shareBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  submitBtn: { backgroundColor: '#EA580C', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  submitBtnDisabled: { opacity: 0.45 },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
