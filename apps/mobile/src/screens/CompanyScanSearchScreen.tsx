import { useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { distributionsApi } from '../services/distributions.api';
import { useAuthStore } from '../store/auth.store';
import {
  SubscriptionBlockedBanner,
  SubscriptionBlockedGuard,
} from '../components/SubscriptionBlockedBanner';
import { SubscriptionStatusHeader } from '../components/SubscriptionStatusHeader';

/**
 * Écran dédié au RESPONSABLE ENTREPRISE (client soumis à l'abonnement de 30 jours).
 * Permet le scan QR et la recherche directe par numéro de série, et bloque l'accès
 * dès que l'abonnement est expiré ou inactif (403 SUBSCRIPTION_EXPIRED).
 */
export default function CompanyScanScreen() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraActive, setCameraActive] = useState(false);
  const [numeroSerie, setNumeroSerie] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(
    'Scannez un QR code ou saisissez un numéro de série pour consulter l’équipement.',
  );

  const subscriptionBlocked = useAuthStore((s) => s.subscriptionBlocked);
  const subscriptionBlockedMessage = useAuthStore(
    (s) => s.subscriptionBlockedMessage,
  );
  const clearSubscriptionBlocked = useAuthStore(
    (s) => s.clearSubscriptionBlocked,
  );

  async function rechercherEquipement(rawQuery: string) {
    const query = rawQuery.trim();
    if (subscriptionBlocked || loading || !query) {
      if (!query) {
        setFeedback('Veuillez saisir ou scanner un code / numéro de série.');
      }
      return;
    }

    setLoading(true);
    setCameraActive(false);
    setFeedback(`Recherche de l’équipement « ${query} »…`);

    try {
      const produit = await distributionsApi.resoudreProduit(query);
      router.push({
        pathname: '/products/[id]',
        params: { id: produit.id },
      });
    } catch (e: unknown) {
      const msg =
        e instanceof Error && e.message.trim().length > 0
          ? e.message
          : 'Équipement introuvable ou vérification impossible.';
      setFeedback(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleCamera() {
    if (subscriptionBlocked) return;
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        setFeedback('Autorisation caméra refusée.');
        return;
      }
    }
    setCameraActive((prev) => !prev);
  }

  if (subscriptionBlocked) {
    return (
      <View style={styles.container}>
        <SubscriptionStatusHeader />
        <View style={styles.headerBadge}>
          <Text style={styles.headerBadgeText}>
            RESPONSABLE ENTREPRISE • SCAN & RECHERCHE SÉRIE
          </Text>
        </View>
        <Text style={styles.title}>Contrôle & Recherche Équipement</Text>
        <SubscriptionBlockedBanner
          blocked={subscriptionBlocked}
          message={subscriptionBlockedMessage ?? undefined}
          onRetry={clearSubscriptionBlocked}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <SubscriptionStatusHeader />
      <View style={styles.headerBadge}>
        <Text style={styles.headerBadgeText}>
          RESPONSABLE ENTREPRISE • SCAN & RECHERCHE SÉRIE
        </Text>
      </View>
      <Text style={styles.title}>Contrôle & Recherche Équipement</Text>

      <SubscriptionBlockedGuard
        blocked={subscriptionBlocked}
        message={subscriptionBlockedMessage ?? undefined}
        onRetry={clearSubscriptionBlocked}
      >
        <View style={styles.card}>
          <Text style={styles.label}>Recherche directe par numéro de série</Text>
          <View style={styles.searchRow}>
            <TextInput
              value={numeroSerie}
              onChangeText={setNumeroSerie}
              placeholder="Ex. SN-PHAOS-2026-001"
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!loading && !subscriptionBlocked}
              onSubmitEditing={() => void rechercherEquipement(numeroSerie)}
              style={styles.input}
            />
            <TouchableOpacity
              onPress={() => void rechercherEquipement(numeroSerie)}
              disabled={loading || subscriptionBlocked}
              activeOpacity={0.85}
              style={[
                styles.searchButton,
                (loading || subscriptionBlocked) && styles.disabledBtn,
              ]}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.searchButtonText}>Rechercher</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        <TouchableOpacity
          onPress={() => void handleToggleCamera()}
          disabled={loading || subscriptionBlocked}
          activeOpacity={0.85}
          style={[
            styles.cameraToggleButton,
            (loading || subscriptionBlocked) && styles.disabledBtn,
          ]}
        >
          <Text style={styles.cameraToggleText}>
            {cameraActive ? 'Fermer le scanner QR' : 'Scanner un QR code'}
          </Text>
        </TouchableOpacity>

        {cameraActive && permission?.granted && (
          <View style={styles.cameraWrapper}>
            <CameraView
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={
                loading || subscriptionBlocked
                  ? undefined
                  : ({ data }) => void rechercherEquipement(data)
              }
            />
          </View>
        )}

        <Text accessibilityLiveRegion="polite" style={styles.feedback}>
          {feedback}
        </Text>
      </SubscriptionBlockedGuard>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: 14, backgroundColor: '#F8FAFC' },
  headerBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  headerBadgeText: {
    color: '#166534',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  title: { fontSize: 22, fontWeight: '700', color: '#0F172A' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  label: { fontSize: 13, fontWeight: '600', color: '#334155' },
  searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#0F172A',
  },
  searchButton: {
    backgroundColor: '#0F172A',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  cameraToggleButton: {
    marginTop: 12,
    backgroundColor: '#1D4ED8',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  cameraToggleText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  cameraWrapper: {
    marginTop: 12,
    height: 280,
    borderRadius: 16,
    overflow: 'hidden',
  },
  camera: { flex: 1 },
  disabledBtn: { opacity: 0.45 },
  feedback: {
    marginTop: 14,
    fontSize: 14,
    color: '#475569',
    textAlign: 'center',
  },
});