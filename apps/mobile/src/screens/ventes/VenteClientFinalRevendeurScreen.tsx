import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useGeolocation } from '../../hooks/useGeolocation';
import { useAuthStore } from '../../store/auth.store';
import {
  ventesApi,
  type MoyenPaiementVente,
} from '../../services/ventes.api';

const MOYENS_PAIEMENT: Array<{ value: MoyenPaiementVente; label: string }> = [
  { value: 'ESPECES', label: 'Espèces' },
  { value: 'ARGENT_MOBILE', label: 'Argent Mobile' },
  { value: 'VIREMENT', label: 'Virement' },
];

export const VenteClientFinalRevendeurScreen: React.FC = () => {
  const router = useRouter();
  const logout = useAuthStore((s) => s.logout);
  const {
    coordonnees,
    enChargement: gpsLoading,
    erreur: gpsError,
    rafraichirPosition,
  } = useGeolocation();

  const [qrCodeFoyer, setQrCodeFoyer] = useState('');
  const [nomAcheteur, setNomAcheteur] = useState('');
  const [telephoneAcheteur, setTelephoneAcheteur] = useState('');
  const [villageFokontany, setVillageFokontany] = useState('');
  const [region, setRegion] = useState('');
  const [tailleMenage, setTailleMenage] = useState('');
  const [prixUnitaire, setPrixUnitaire] = useState('');
  const [moyenPaiement, setMoyenPaiement] =
    useState<MoyenPaiementVente>('ESPECES');

  const [submitting, setSubmitting] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);

  const handleLogout = async () => {
    await logout();
    router.replace('/LoginScreen' as Href);
  };

  const handleEnregistrerVente = async () => {
    setErreur(null);
    setSucces(null);

    if (!qrCodeFoyer.trim()) {
      setErreur('Veuillez saisir ou scanner le QR code du foyer.');
      return;
    }
    if (
      !nomAcheteur.trim() ||
      !telephoneAcheteur.trim() ||
      !villageFokontany.trim() ||
      !region.trim()
    ) {
      setErreur(
        "Le nom de l'acheteur, le téléphone, le Village / Fokontany et la région sont obligatoires.",
      );
      return;
    }
    if (!coordonnees) {
      setErreur(
        'Coordonnées GPS requises. Appuyez sur « Utiliser ma position ».',
      );
      return;
    }

    const prix = Number((prixUnitaire || '0').replace(',', '.'));
    const taille = tailleMenage.trim()
      ? Number.parseInt(tailleMenage.trim(), 10)
      : undefined;

    setSubmitting(true);
    try {
      await ventesApi.creerVenteMenageRevendeur({
        qr_code_foyer: qrCodeFoyer.trim(),
        nom_acheteur: nomAcheteur.trim(),
        telephone_acheteur: telephoneAcheteur.trim(),
        adresse_village_fokontany: villageFokontany.trim(),
        region: region.trim(),
        taille_menage:
          typeof taille === 'number' && Number.isFinite(taille) && taille > 0
            ? taille
            : undefined,
        prix_unitaire: Number.isFinite(prix) && prix >= 0 ? prix : 0,
        moyen_paiement: moyenPaiement,
        latitude: coordonnees.latitude,
        longitude: coordonnees.longitude,
      });

      setSucces('Vente enregistrée avec succès.');
      Alert.alert(
        'Vente enregistrée',
        `Le foyer ${qrCodeFoyer.trim()} a été vendu à ${nomAcheteur.trim()}.`,
      );
      setQrCodeFoyer('');
      setNomAcheteur('');
      setTelephoneAcheteur('');
      setVillageFokontany('');
      setRegion('');
      setTailleMenage('');
      setPrixUnitaire('');
    } catch (err: unknown) {
      setErreur(
        err instanceof Error
          ? err.message
          : "Erreur lors de l'enregistrement de la vente.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.topRow}>
        <Text style={styles.badge}>REVENDEUR PHAOS</Text>
        <TouchableOpacity onPress={() => void handleLogout()}>
          <Text style={styles.logoutLink}>Déconnexion</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.title}>Enregistrer une vente</Text>
      <Text style={styles.subtitle}>
        Scannez ou saisissez le QR code du foyer, puis identifiez l&apos;acheteur.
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
        <Text style={styles.label}>QR code du foyer *</Text>
        <View style={styles.qrRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={qrCodeFoyer}
            onChangeText={setQrCodeFoyer}
            placeholder="ex: PT-002-000077"
            autoCapitalize="characters"
          />
          <TouchableOpacity
            style={styles.scanBtn}
            onPress={() => router.push('/products/scan' as Href)}
          >
            <Text style={styles.scanBtnText}>Scanner</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.label}>Nom de l&apos;acheteur *</Text>
        <TextInput
          style={styles.input}
          value={nomAcheteur}
          onChangeText={setNomAcheteur}
          placeholder="Nom complet"
        />

        <Text style={styles.label}>Téléphone *</Text>
        <TextInput
          style={styles.input}
          keyboardType="phone-pad"
          value={telephoneAcheteur}
          onChangeText={setTelephoneAcheteur}
          placeholder="+261 34 00 000 00"
        />

        <Text style={styles.label}>Village / Fokontany *</Text>
        <TextInput
          style={styles.input}
          value={villageFokontany}
          onChangeText={setVillageFokontany}
          placeholder="Village / Fokontany"
        />

        <Text style={styles.label}>Région *</Text>
        <TextInput
          style={styles.input}
          value={region}
          onChangeText={setRegion}
          placeholder="ex: Analamanga"
        />

        <Text style={styles.label}>Taille du ménage</Text>
        <TextInput
          style={styles.input}
          keyboardType="number-pad"
          value={tailleMenage}
          onChangeText={setTailleMenage}
          placeholder="ex: 5"
        />

        <Text style={styles.label}>Prix unitaire (Ar)</Text>
        <TextInput
          style={styles.input}
          keyboardType="numeric"
          value={prixUnitaire}
          onChangeText={setPrixUnitaire}
          placeholder="ex: 50000"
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
          <Text style={styles.sectionTitle}>Localisation GPS</Text>
          <TouchableOpacity
            style={styles.gpsBtn}
            onPress={() => void rafraichirPosition()}
          >
            <Text style={styles.gpsBtnText}>Utiliser ma position</Text>
          </TouchableOpacity>
        </View>

        {gpsLoading ? (
          <ActivityIndicator />
        ) : coordonnees ? (
          <View style={styles.coordsRow}>
            <Text style={styles.coordsText}>
              Latitude : {coordonnees.latitude.toFixed(6)}
            </Text>
            <Text style={styles.coordsText}>
              Longitude : {coordonnees.longitude.toFixed(6)}
            </Text>
          </View>
        ) : (
          <Text style={styles.errorText}>
            {gpsError || 'Position GPS non détectée'}
          </Text>
        )}
      </View>

      <TouchableOpacity
        style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
        disabled={submitting}
        onPress={() => void handleEnregistrerVente()}
      >
        {submitting ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.submitBtnText}>Enregistrer la vente</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
};

export default VenteClientFinalRevendeurScreen;

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, backgroundColor: '#F8FAFC', paddingBottom: 40, paddingTop: 48 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: { fontSize: 11, fontWeight: '700', color: '#EA580C', backgroundColor: '#FFEDD5', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  logoutLink: { fontSize: 13, fontWeight: '600', color: '#DC2626' },
  title: { fontSize: 22, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontSize: 13, color: '#475569' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#E2E8F0', gap: 8 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  label: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 4 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 14, backgroundColor: '#FFFFFF' },
  qrRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  scanBtn: { backgroundColor: '#0F172A', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 11 },
  scanBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#F8FAFC' },
  chipActive: { borderColor: '#EA580C', backgroundColor: '#FFF7ED' },
  chipText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  chipTextActive: { color: '#EA580C' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  gpsBtn: { backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#6EE7B7', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  gpsBtnText: { color: '#047857', fontSize: 12, fontWeight: '700' },
  coordsRow: { gap: 2 },
  coordsText: { fontSize: 13, fontWeight: '600', color: '#166534' },
  errorBox: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5', borderWidth: 1, borderRadius: 10, padding: 12 },
  errorText: { color: '#991B1B', fontSize: 13 },
  successBox: { backgroundColor: '#ECFDF5', borderColor: '#6EE7B7', borderWidth: 1, borderRadius: 10, padding: 12 },
  successText: { color: '#065F46', fontSize: 13, fontWeight: '600' },
  submitBtn: { backgroundColor: '#EA580C', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  submitBtnDisabled: { opacity: 0.45 },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
