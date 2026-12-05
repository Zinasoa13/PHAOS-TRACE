import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { authenticatedFetch } from '../services/api-client';
import { authStorage } from '../services/auth.storage';
import { useAuthStore } from '../store/auth.store';
import {
  SubscriptionBlockedBanner,
  SubscriptionBlockedGuard,
} from '../components/SubscriptionBlockedBanner';
import { SubscriptionStatusHeader } from '../components/SubscriptionStatusHeader';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://192.168.42.75:3000';

interface DolibarrProductLookupResult {
  produit: {
    id: string;
    numero_serie: string;
    modele: string;
    categorie?: string;
    combustible?: string;
    materiau?: string;
    dimensions?: string;
    prix_indicatif?: number;
    statut_conformite?: string;
    statut_stock?: string;
    codeQr?: { id: string; code: string; statut: string } | null;
    lotProduit?: { id: string; code_lot: string } | null;
  } | null;
  dolibarr: {
    id?: string | number;
    ref?: string;
    label?: string;
    description?: string;
    note_public?: string;
    price?: string | number;
    price_ttc?: string | number;
    status?: string | number;
  } | null;
  statut_stock_effectif: string | null;
  stock_disponible: number | null;
  disponible: boolean;
  source_statut_stock: 'phaos' | 'dolibarr';
  source_donnees: 'dolibarr' | 'local_fallback';
  dolibarr_indisponible: boolean;
  message_information?: string;
}

/**
 * Écran dédié au RESPONSABLE ENTREPRISE (lecture seule).
 * Permet uniquement le scan QR code ou la recherche par numéro de série
 * et affiche la fiche produit provenant de Dolibarr sans aucun droit de modification.
 */
export default function ResponsableEntrepriseLookupScreen() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraActive, setCameraActive] = useState(false);
  const [queryText, setQueryText] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(
    'Scannez un QR code ou saisissez un numéro de série pour consulter la fiche produit Dolibarr.',
  );
  const [fiche, setFiche] = useState<DolibarrProductLookupResult | null>(null);
  const [deconnexionEnCours, setDeconnexionEnCours] = useState(false);

  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const subscriptionBlocked = useAuthStore((s) => s.subscriptionBlocked);
  const subscriptionBlockedMessage = useAuthStore((s) => s.subscriptionBlockedMessage);
  const clearSubscriptionBlocked = useAuthStore((s) => s.clearSubscriptionBlocked);

  async function handleLogout() {
    if (deconnexionEnCours) return;
    setDeconnexionEnCours(true);
    try {
      await logout();
      router.replace('/LoginScreen' as never);
    } finally {
      setDeconnexionEnCours(false);
    }
  }

  async function rechercherFicheDolibarr(rawQuery: string) {
    const terme = rawQuery.trim();
    if (subscriptionBlocked || loading || !terme) {
      if (!terme) {
        setFeedback('Veuillez saisir ou scanner un QR code / numéro de série.');
      }
      return;
    }

    setLoading(true);
    setCameraActive(false);
    setFiche(null);
    setFeedback(`Consultation Dolibarr pour « ${terme} »…`);

    try {
      const token = await authStorage.getAccessToken();
      const response = await authenticatedFetch(
        `${API_BASE}/api/v1/dolibarr/products/lookup?q=${encodeURIComponent(terme)}`,
        {
          headers: {
            'x-channel': 'MOBILE',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        },
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = Array.isArray(body.message) ? body.message.join(', ') : body.message;
        throw new Error(msg || `Erreur serveur (${response.status})`);
      }

      const resultat: DolibarrProductLookupResult = body.data ?? body;
      setFiche(resultat);
      setFeedback(
        resultat.dolibarr_indisponible
          ? resultat.message_information || 'Dolibarr indisponible : données locales affichées.'
          : resultat.source_statut_stock === 'phaos'
            ? 'Fiche Dolibarr chargée; statut et disponibilité confirmés par le registre PHAOS.'
            : 'Fiche produit Dolibarr chargée en lecture seule.',
      );
    } catch (e: unknown) {
      const msg =
        e instanceof Error && e.message.trim().length > 0
          ? e.message
          : 'Produit introuvable ou consultation impossible.';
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

  const nomComplet = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.username || 'Responsable Entreprise';

  if (subscriptionBlocked) {
    return (
      <View style={styles.container}>
        <SubscriptionStatusHeader />
        <View style={styles.topRow}>
          <View style={styles.headerBadge}>
            <Text style={styles.headerBadgeText}>RESPONSABLE ENTREPRISE • LECTURE SEULE</Text>
          </View>
          <Pressable onPress={() => void handleLogout()} style={styles.logoutBtn}>
            <Text style={styles.logoutText}>Déconnexion</Text>
          </Pressable>
        </View>
        <Text style={styles.title}>Consultation Fiche Produit Dolibarr</Text>
        <SubscriptionBlockedBanner
          blocked={subscriptionBlocked}
          message={subscriptionBlockedMessage ?? undefined}
          onRetry={clearSubscriptionBlocked}
        />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <SubscriptionStatusHeader />

      <View style={styles.topRow}>
        <View style={styles.headerBadge}>
          <Text style={styles.headerBadgeText}>RESPONSABLE ENTREPRISE • LECTURE SEULE</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => void handleLogout()}
          disabled={deconnexionEnCours}
          style={styles.logoutBtn}
        >
          <Text style={styles.logoutText}>{deconnexionEnCours ? '...' : 'Déconnexion'}</Text>
        </Pressable>
      </View>

      <Text style={styles.userSub}>{nomComplet}</Text>
      <Text style={styles.title}>Consultation Fiche Produit Dolibarr</Text>

      <SubscriptionBlockedGuard
        blocked={subscriptionBlocked}
        message={subscriptionBlockedMessage ?? undefined}
        onRetry={clearSubscriptionBlocked}
      >
        <View style={styles.card}>
          <Text style={styles.label}>Recherche par numéro de série ou code QR</Text>
          <View style={styles.searchRow}>
            <TextInput
              value={queryText}
              onChangeText={setQueryText}
              placeholder="Ex: PHS-2026-FBA-000123"
              placeholderTextColor="#64748b"
              autoCapitalize="characters"
              autoCorrect={false}
              style={styles.input}
              onSubmitEditing={() => void rechercherFicheDolibarr(queryText)}
            />
            <TouchableOpacity
              style={[styles.searchBtn, loading && styles.btnDisabled]}
              onPress={() => void rechercherFicheDolibarr(queryText)}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <Text style={styles.searchBtnText}>Rechercher</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        <TouchableOpacity
          style={styles.scanToggleBtn}
          onPress={() => void handleToggleCamera()}
          disabled={loading}
        >
          <Text style={styles.scanToggleBtnText}>
            {cameraActive ? 'Fermer le scanner QR' : 'Scanner un QR code'}
          </Text>
        </TouchableOpacity>

        {cameraActive && (
          <View style={styles.cameraContainer}>
            <CameraView
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={
                loading ? undefined : ({ data }) => void rechercherFicheDolibarr(data)
              }
            />
          </View>
        )}

        <Text accessibilityLiveRegion="polite" style={styles.feedback}>
          {feedback}
        </Text>

        {fiche && (
          <View style={styles.resultCard}>
            <View style={styles.resultHeader}>
              <Text style={styles.resultTitle}>
                {fiche.dolibarr?.label || fiche.produit?.modele || 'Fiche Produit'}
              </Text>
              <View style={styles.sourceBadge}>
                <Text style={styles.sourceBadgeText}>
                  {fiche.source_donnees === 'dolibarr' ? 'Dolibarr' : 'Local'}
                </Text>
              </View>
            </View>

            <View style={styles.row}>
              <Text style={styles.rowLabel}>Référence Dolibarr</Text>
              <Text style={styles.rowValue}>{fiche.dolibarr?.ref || fiche.produit?.numero_serie || '—'}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Numéro de série</Text>
              <Text style={styles.rowValue}>{fiche.produit?.numero_serie || fiche.dolibarr?.ref || '—'}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Statut stock</Text>
              <Text style={styles.rowValue}>{fiche.statut_stock_effectif || fiche.produit?.statut_stock || '—'}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Disponibilité en stock</Text>
              <Text style={styles.rowValue}>
                {fiche.disponible ? `${fiche.stock_disponible ?? 'Disponible'}` : 'Non disponible'}
              </Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Statut QR code</Text>
              <Text style={styles.rowValue}>{fiche.produit?.codeQr?.statut || '—'}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Prix Dolibarr</Text>
              <Text style={styles.rowValue}>
                {fiche.dolibarr?.price_ttc ?? fiche.dolibarr?.price ?? fiche.produit?.prix_indicatif ?? '—'}
              </Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Lot</Text>
              <Text style={styles.rowValue}>{fiche.produit?.lotProduit?.code_lot || '—'}</Text>
            </View>
            {(fiche.dolibarr?.description || fiche.dolibarr?.note_public) && (
              <View style={styles.descriptionBox}>
                <Text style={styles.rowLabel}>Description Dolibarr</Text>
                <Text style={styles.descriptionText}>
                  {fiche.dolibarr?.description || fiche.dolibarr?.note_public}
                </Text>
              </View>
            )}
          </View>
        )}
      </SubscriptionBlockedGuard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 16, backgroundColor: '#0f172a', gap: 12 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  headerBadge: {
    backgroundColor: '#1e3a8a',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flex: 1,
  },
  headerBadgeText: { color: '#bfdbfe', fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },
  logoutBtn: {
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  logoutText: { color: '#e2e8f0', fontSize: 12, fontWeight: '700' },
  userSub: { color: '#94a3b8', fontSize: 13 },
  title: { color: '#f8fafc', fontSize: 20, fontWeight: '800' },
  card: {
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 8,
  },
  label: { color: '#cbd5e1', fontSize: 13, fontWeight: '600' },
  searchRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: '#0f172a',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 44,
    color: '#f8fafc',
  },
  searchBtn: {
    backgroundColor: '#2563eb',
    borderRadius: 8,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnDisabled: { opacity: 0.6 },
  searchBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  scanToggleBtn: {
    backgroundColor: '#0284c7',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  scanToggleBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  cameraContainer: { height: 260, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#334155' },
  camera: { flex: 1 },
  feedback: { color: '#cbd5e1', fontSize: 13, textAlign: 'center', paddingVertical: 4 },
  resultCard: {
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 10,
  },
  resultHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  resultTitle: { color: '#f8fafc', fontSize: 17, fontWeight: '800', flex: 1 },
  sourceBadge: {
    backgroundColor: '#065f46',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  sourceBadgeText: { color: '#a7f3d0', fontSize: 11, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
    paddingBottom: 6,
  },
  rowLabel: { color: '#94a3b8', fontSize: 13 },
  rowValue: { color: '#f8fafc', fontSize: 13, fontWeight: '600' },
  descriptionBox: { gap: 4, paddingTop: 4 },
  descriptionText: { color: '#e2e8f0', fontSize: 13, lineHeight: 18 },
});
