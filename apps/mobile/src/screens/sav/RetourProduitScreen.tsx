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
import { useRouter, type Href } from 'expo-router';
import {
  CameraPreuveModal,
  type PhotoPreuveItem,
} from '../../components/CameraPreuveModal';
import { useGeolocation } from '../../hooks/useGeolocation';
import { estAgentTerrainPhaos } from '../../navigation/roleRoutes';
import {
  savApi,
  type EntrepriseEntrepotsItem,
} from '../../services/sav.api';
import { useAuthStore } from '../../store/auth.store';
import { compresserImages } from '../../utils/imageCompression';

export const RetourProduitScreen: React.FC = () => {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const autorise = useMemo(
    () =>
      estAgentTerrainPhaos(
        user?.role?.nom,
        user?.type_agent,
        user?.sous_role,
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
  const [entreprises, setEntreprises] = useState<EntrepriseEntrepotsItem[]>([]);
  const [chargementEntreprises, setChargementEntreprises] = useState(true);
  const [erreurEntreprises, setErreurEntreprises] = useState<string | null>(null);
  // Clé du groupe sélectionné ('__sans__' pour les entrepôts sans entreprise).
  const [entrepriseCle, setEntrepriseCle] = useState<string | null>(null);
  const [entrepotId, setEntrepotId] = useState<string | null>(null);
  const [photos, setPhotos] = useState<PhotoPreuveItem[]>([]);
  const [cameraVisible, setCameraVisible] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);

  const chargerEntreprises = useCallback(async () => {
    setChargementEntreprises(true);
    setErreurEntreprises(null);
    try {
      setEntreprises(await savApi.listerEntreprisesEntrepots());
    } catch (err: unknown) {
      setErreurEntreprises(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les entreprises et leurs entrepôts.',
      );
    } finally {
      setChargementEntreprises(false);
    }
  }, []);

  useEffect(() => {
    if (!autorise) return;
    void chargerEntreprises();
  }, [autorise, chargerEntreprises]);

  const cleEntreprise = (entreprise: EntrepriseEntrepotsItem) =>
    entreprise.id ?? '__sans__';
  const entrepriseSelectionnee = useMemo(
    () => entreprises.find((e) => cleEntreprise(e) === entrepriseCle) ?? null,
    [entreprises, entrepriseCle],
  );

  if (!autorise) {
    return (
      <View style={styles.blockedContainer}>
        <Text style={styles.blockedTitle}>Accès restreint — Profil PHAOS</Text>
        <Text style={styles.blockedText}>
          Seul un Agent terrain simple sous profil PHAOS peut enregistrer un
          retour SAV.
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
      setErreur('Le motif du retour est obligatoire.');
      return;
    }
    if (!entrepriseSelectionnee) {
      setErreur("Veuillez sélectionner l'entreprise du produit retourné.");
      return;
    }
    if (!entrepotId) {
      setErreur("Veuillez cocher l'entrepôt de retour.");
      return;
    }
    if (photos.length === 0) {
      setErreur(
        "Veuillez capturer au moins une photo attestant de l'état du matériel.",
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
      const res = await savApi.creerRetour({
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
        res.message || 'Retour produit SAV enregistré et réintégré en stock.';
      setSucces(msg);
      Alert.alert('Retour SAV enregistré', msg);
      setNumeroSerie('');
      setMotif('');
      setPhotos([]);
    } catch (err: unknown) {
      setErreur(
        err instanceof Error
          ? err.message
          : "Erreur lors de l'enregistrement du retour SAV.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.badge}>
        <Text style={styles.badgeText}>AGENT TERRAIN SIMPLE • SAV RETOUR</Text>
      </View>
      <Text style={styles.title}>Retour produit SAV</Text>
      <Text style={styles.subtitle}>
        Scannez ou saisissez le numéro de série du foyer retourné, précisez le
        motif et joignez les photos d&apos;état.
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
        <Text style={styles.sectionTitle}>1. Produit retourné *</Text>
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
        <Text style={styles.sectionTitle}>2. Motif du retour *</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          multiline
          value={motif}
          onChangeText={setMotif}
          placeholder="Décrivez l'état ou la raison du retour produit..."
        />

      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>3. Entreprise *</Text>
        {chargementEntreprises ? (
          <ActivityIndicator />
        ) : erreurEntreprises ? (
          <View style={{ gap: 4 }}>
            <Text style={styles.errorText}>{erreurEntreprises}</Text>
            <TouchableOpacity onPress={() => void chargerEntreprises()}>
              <Text style={styles.link}>Réessayer</Text>
            </TouchableOpacity>
          </View>
        ) : entreprises.length === 0 ? (
          <Text style={styles.muted}>Aucune entreprise enregistrée.</Text>
        ) : (
          <View style={styles.chipRow}>
            {entreprises.map((entreprise) => {
              const cle = cleEntreprise(entreprise);
              const actif = cle === entrepriseCle;
              return (
                <TouchableOpacity
                  key={cle}
                  onPress={() => {
                    setEntrepriseCle(cle);
                    // Un seul entrepôt : il est coché d'office.
                    setEntrepotId(
                      entreprise.entrepots.length === 1
                        ? entreprise.entrepots[0].id
                        : null,
                    );
                  }}
                  style={[styles.chip, actif && styles.chipActive]}
                >
                  <Text style={[styles.chipText, actif && styles.chipTextActive]}>
                    {entreprise.nom} ({entreprise.entrepots.length})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {entrepriseSelectionnee ? (
          <>
            <Text style={styles.label}>
              Entrepôts de {entrepriseSelectionnee.nom} — cochez l&apos;entrepôt
              de retour *
            </Text>
            {entrepriseSelectionnee.entrepots.length === 0 ? (
              <Text style={styles.muted}>
                Aucun entrepôt enregistré pour cette entreprise.
              </Text>
            ) : (
              entrepriseSelectionnee.entrepots.map((entrepot) => {
                const coche = entrepot.id === entrepotId;
                return (
                  <TouchableOpacity
                    key={entrepot.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: coche }}
                    onPress={() => setEntrepotId(coche ? null : entrepot.id)}
                    style={[styles.entrepotItem, coche && styles.entrepotItemActif]}
                  >
                    <View style={[styles.checkbox, coche && styles.checkboxActif]}>
                      {coche ? <Text style={styles.checkboxCoche}>✓</Text> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.entrepotNom}>{entrepot.nom}</Text>
                      <Text style={styles.entrepotInfo}>
                        {[entrepot.code, entrepot.region].filter(Boolean).join(' · ')}
                        {entrepot.is_default ? ' · par défaut' : ''}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </>
        ) : null}
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>
            4. Photos d&apos;état ({photos.length}) *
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
          <Text style={styles.sectionTitle}>5. GPS certifié (auto)</Text>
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
          <Text style={styles.submitBtnText}>Valider le retour SAV</Text>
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

export default RetourProduitScreen;

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, backgroundColor: '#F8FAFC', paddingBottom: 40 },
  blockedContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 10 },
  blockedTitle: { fontSize: 18, fontWeight: '700', color: '#991B1B' },
  blockedText: { fontSize: 14, color: '#475569', textAlign: 'center' },
  badge: { alignSelf: 'flex-start', backgroundColor: '#FFEDD5', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  badgeText: { color: '#9A3412', fontSize: 11, fontWeight: '700' },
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
  chipActive: { borderColor: '#EA580C', backgroundColor: '#FFF7ED' },
  chipText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  chipTextActive: { color: '#EA580C' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: '#EA580C', fontSize: 13, fontWeight: '600' },
  muted: { fontSize: 13, color: '#64748B', fontStyle: 'italic' },
  thumbnail: { width: 72, height: 72, borderRadius: 8 },
  gpsText: { fontSize: 13, fontWeight: '600', color: '#166534' },
  entrepotItem: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, padding: 10, backgroundColor: '#F8FAFC' },
  entrepotItemActif: { borderColor: '#EA580C', backgroundColor: '#FFF7ED' },
  entrepotNom: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  entrepotInfo: { fontSize: 12, color: '#64748B' },
  checkbox: { width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: '#94A3B8', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  checkboxActif: { borderColor: '#EA580C', backgroundColor: '#EA580C' },
  checkboxCoche: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', lineHeight: 16 },
  errorBox: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5', borderWidth: 1, borderRadius: 10, padding: 12 },
  errorText: { color: '#991B1B', fontSize: 13 },
  successBox: { backgroundColor: '#ECFDF5', borderColor: '#6EE7B7', borderWidth: 1, borderRadius: 10, padding: 12 },
  successText: { color: '#065F46', fontSize: 13, fontWeight: '600' },
  submitBtn: { backgroundColor: '#EA580C', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  submitBtnDisabled: { opacity: 0.45 },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
