import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';

import { CameraPreuveModal, PhotoPreuveItem } from '../components/CameraPreuveModal';
import { useGeolocation } from '../hooks/useGeolocation';
import {
  transfersApi,
  EntrepotItem,
  ExpedierTransfertPayload,
} from '../services/transfers.api';

type EtapeExpedition =
  | 'entrepots'
  | 'produits'
  | 'photos_chargement'
  | 'photo_bon'
  | 'recapitulatif';

/**
 * Écran mobile de déclaration de départ de transfert (Tâche 8.2).
 *
 * Flux en 5 étapes :
 *  1. Sélection entrepôt source → destination
 *  2. Sélection des produits (lot ou saisie manuelle d'UUIDs)
 *  3. Photos du chargement (≥ 1 obligatoire, via CameraPreuveModal)
 *  4. Photo du bon d'enlèvement (optionnelle)
 *  5. Récapitulatif + GPS + bouton « Déclarer le départ »
 */
export function TransfertExpeditionScreen() {
  // ── GPS ──────────────────────────────────────────────────────────────────
  const { coordonnees, enChargement: gpsEnChargement, erreur: erreurGps, rafraichirPosition } =
    useGeolocation();

  // ── Étape active ─────────────────────────────────────────────────────────
  const [etape, setEtape] = useState<EtapeExpedition>('entrepots');

  // ── Entrepôts ─────────────────────────────────────────────────────────────
  const [entrepots, setEntrepots] = useState<EntrepotItem[]>([]);
  const [chargementEntrepots, setChargementEntrepots] = useState(false);
  const [entrepotSourceId, setEntrepotSourceId] = useState('');
  const [entrepotDestinationId, setEntrepotDestinationId] = useState('');

  // ── Produits ──────────────────────────────────────────────────────────────
  const [referenceLot, setReferenceLot] = useState('');
  const [produitIdsSaisis, setProduitIdsSaisis] = useState(''); // UUIDs séparés par virgule

  // ── Photos ────────────────────────────────────────────────────────────────
  const [photosChargement, setPhotosChargement] = useState<PhotoPreuveItem[]>([]);
  const [photoBonEnlevement, setPhotoBonEnlevement] = useState<PhotoPreuveItem | undefined>();
  const [cameraVisible, setCameraVisible] = useState(false);
  const [cameraContexte, setCameraContexte] = useState<'chargement' | 'bon'>('chargement');

  // ── Soumission ────────────────────────────────────────────────────────────
  const [soumissionEnCours, setSoumissionEnCours] = useState(false);
  const [resultat, setResultat] = useState<{ id: string; nombreProduits: number; unites: number } | null>(null);

  // ─── Chargement des entrepôts à la première ouverture de l'étape ─────────
  const chargerEntrepots = useCallback(async () => {
    if (entrepots.length > 0) return;
    setChargementEntrepots(true);
    try {
      const liste = await transfersApi.listerEntrepots();
      setEntrepots(liste);
    } catch {
      Alert.alert('Erreur', 'Impossible de charger la liste des entrepôts.');
    } finally {
      setChargementEntrepots(false);
    }
  }, [entrepots.length]);

  React.useEffect(() => {
    chargerEntrepots();
  }, [chargerEntrepots]);

  // ─── Ouverture caméra ────────────────────────────────────────────────────
  const ouvrirCamera = (contexte: 'chargement' | 'bon') => {
    setCameraContexte(contexte);
    setCameraVisible(true);
  };

  const surChangementPhotos = (photos: PhotoPreuveItem[]) => {
    if (cameraContexte === 'chargement') {
      setPhotosChargement(photos);
    } else {
      setPhotoBonEnlevement(photos[photos.length - 1]);
    }
  };

  // ─── Validation conditions de soumission ─────────────────────────────────
  const peutSoumettre =
    entrepotSourceId &&
    entrepotDestinationId &&
    entrepotSourceId !== entrepotDestinationId &&
    (referenceLot.trim() || produitIdsSaisis.trim()) &&
    photosChargement.length >= 1 &&
    coordonnees !== null;

  // ─── Soumission ───────────────────────────────────────────────────────────
  const declarerDepart = async () => {
    if (!peutSoumettre || !coordonnees) return;
    setSoumissionEnCours(true);

    try {
      const payload: ExpedierTransfertPayload = {
        entrepot_source_id: entrepotSourceId,
        entrepot_destination_id: entrepotDestinationId,
        latitude_expedition: coordonnees.latitude,
        longitude_expedition: coordonnees.longitude,
        date_expedition: new Date().toISOString(),
      };

      if (referenceLot.trim()) {
        payload.reference_lot = referenceLot.trim();
      } else {
        payload.produit_ids = produitIdsSaisis
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }

      const res = await transfersApi.expedier(
        payload,
        photosChargement,
        photoBonEnlevement,
      );

      setResultat({
        id: res.transfert.id,
        nombreProduits: res.nombreProduits,
        unites: res.unites_en_transit,
      });
    } catch (err: any) {
      Alert.alert('Erreur de départ', err.message || 'Une erreur est survenue.');
    } finally {
      setSoumissionEnCours(false);
    }
  };

  // ─── Réinitialisation ─────────────────────────────────────────────────────
  const reinitialiser = () => {
    setEntrepotSourceId('');
    setEntrepotDestinationId('');
    setReferenceLot('');
    setProduitIdsSaisis('');
    setPhotosChargement([]);
    setPhotoBonEnlevement(undefined);
    setResultat(null);
    setEtape('entrepots');
  };

  // ─── Succès ───────────────────────────────────────────────────────────────
  if (resultat) {
    return (
      <View style={[styles.container, styles.centered]}>
        <View style={styles.successCard}>
          <Text style={styles.successIcon}>✅</Text>
          <Text style={styles.successTitle}>Départ déclaré !</Text>
          <Text style={styles.successSubtitle}>
            {resultat.nombreProduits} produit(s) · {resultat.unites} unité(s) en transit
          </Text>
          <Text style={styles.successId}>Transfert #{resultat.id.slice(-8).toUpperCase()}</Text>
          <TouchableOpacity style={styles.newTransferBtn} onPress={reinitialiser}>
            <Text style={styles.newTransferBtnText}>Nouveau transfert</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* En-tête avec barre d'étapes */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Départ de transfert</Text>
        <View style={styles.etapesBarre}>
          {(['entrepots', 'produits', 'photos_chargement', 'photo_bon', 'recapitulatif'] as EtapeExpedition[]).map(
            (e, i) => (
              <View
                key={e}
                style={[
                  styles.etapeDot,
                  etape === e && styles.etapeDotActive,
                  ['entrepots', 'produits', 'photos_chargement', 'photo_bon', 'recapitulatif'].indexOf(etape) > i &&
                    styles.etapeDotDone,
                ]}
              />
            ),
          )}
        </View>
      </View>

      <ScrollView style={styles.corps} contentContainerStyle={{ paddingBottom: 32 }}>
        {/* ── Étape 1 : Entrepôts ─────────────────────────────────────── */}
        {etape === 'entrepots' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitre}>1 / 5 — Entrepôts</Text>

            <Text style={styles.label}>Entrepôt source (expéditeur)</Text>
            {chargementEntrepots ? (
              <ActivityIndicator color="#2563eb" style={{ marginBottom: 12 }} />
            ) : (
              entrepots.map((e) => (
                <TouchableOpacity
                  key={e.id}
                  style={[
                    styles.entrepotCard,
                    entrepotSourceId === e.id && styles.entrepotCardSelected,
                  ]}
                  onPress={() => setEntrepotSourceId(e.id)}
                >
                  <Text style={styles.entrepotNom}>{e.nom}</Text>
                  <Text style={styles.entrepotLieu}>{e.libelle_lieu}</Text>
                </TouchableOpacity>
              ))
            )}

            <Text style={[styles.label, { marginTop: 16 }]}>Entrepôt destination (récepteur)</Text>
            {entrepots
              .filter((e) => e.id !== entrepotSourceId)
              .map((e) => (
                <TouchableOpacity
                  key={e.id}
                  style={[
                    styles.entrepotCard,
                    entrepotDestinationId === e.id && styles.entrepotCardSelected,
                  ]}
                  onPress={() => setEntrepotDestinationId(e.id)}
                >
                  <Text style={styles.entrepotNom}>{e.nom}</Text>
                  <Text style={styles.entrepotLieu}>{e.libelle_lieu}</Text>
                </TouchableOpacity>
              ))}

            <TouchableOpacity
              style={[
                styles.btnSuivant,
                (!entrepotSourceId || !entrepotDestinationId) && styles.btnDesactive,
              ]}
              onPress={() => setEtape('produits')}
              disabled={!entrepotSourceId || !entrepotDestinationId}
            >
              <Text style={styles.btnSuivantTexte}>Suivant →</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── Étape 2 : Produits ──────────────────────────────────────── */}
        {etape === 'produits' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitre}>2 / 5 — Produits</Text>

            <Text style={styles.label}>Référence de lot (tout le lot)</Text>
            <TextInput
              style={styles.input}
              placeholder="ex. LOT-2026-001"
              placeholderTextColor="#64748b"
              value={referenceLot}
              onChangeText={(t) => { setReferenceLot(t); if (t) setProduitIdsSaisis(''); }}
              autoCapitalize="characters"
            />

            <Text style={styles.ouSeparateur}>— OU —</Text>

            <Text style={styles.label}>Identifiants produits (UUIDs, séparés par virgule)</Text>
            <TextInput
              style={[styles.input, { height: 80 }]}
              placeholder="uuid1, uuid2, uuid3..."
              placeholderTextColor="#64748b"
              value={produitIdsSaisis}
              onChangeText={(t) => { setProduitIdsSaisis(t); if (t) setReferenceLot(''); }}
              multiline
            />

            <View style={styles.navRow}>
              <TouchableOpacity style={styles.btnRetour} onPress={() => setEtape('entrepots')}>
                <Text style={styles.btnRetourTexte}>← Retour</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.btnSuivant,
                  { flex: 1 },
                  !referenceLot.trim() && !produitIdsSaisis.trim() && styles.btnDesactive,
                ]}
                onPress={() => setEtape('photos_chargement')}
                disabled={!referenceLot.trim() && !produitIdsSaisis.trim()}
              >
                <Text style={styles.btnSuivantTexte}>Suivant →</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Étape 3 : Photos du chargement ──────────────────────────── */}
        {etape === 'photos_chargement' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitre}>3 / 5 — Photos du chargement</Text>
            <Text style={styles.sousTitre}>
              Photographiez le chargement dans le véhicule (≥ 1 photo obligatoire).
            </Text>

            <TouchableOpacity style={styles.btnCamera} onPress={() => ouvrirCamera('chargement')}>
              <Text style={styles.btnCameraTexte}>📷 Ouvrir la caméra</Text>
            </TouchableOpacity>

            {photosChargement.length > 0 && (
              <Text style={styles.compteurPhotos}>
                {photosChargement.length} photo(s) capturée(s) ✅
              </Text>
            )}

            <View style={styles.navRow}>
              <TouchableOpacity style={styles.btnRetour} onPress={() => setEtape('produits')}>
                <Text style={styles.btnRetourTexte}>← Retour</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btnSuivant, { flex: 1 }, photosChargement.length === 0 && styles.btnDesactive]}
                onPress={() => setEtape('photo_bon')}
                disabled={photosChargement.length === 0}
              >
                <Text style={styles.btnSuivantTexte}>Suivant →</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Étape 4 : Photo bon d'enlèvement ────────────────────────── */}
        {etape === 'photo_bon' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitre}>4 / 5 — Bon d'enlèvement</Text>
            <Text style={styles.sousTitre}>
              Photographiez le bon d'enlèvement signé (optionnel, mais recommandé).
            </Text>

            <TouchableOpacity style={styles.btnCamera} onPress={() => ouvrirCamera('bon')}>
              <Text style={styles.btnCameraTexte}>📄 Photographier le bon</Text>
            </TouchableOpacity>

            {photoBonEnlevement && (
              <Text style={styles.compteurPhotos}>Bon d'enlèvement capturé ✅</Text>
            )}

            <View style={styles.navRow}>
              <TouchableOpacity style={styles.btnRetour} onPress={() => setEtape('photos_chargement')}>
                <Text style={styles.btnRetourTexte}>← Retour</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btnSuivant, { flex: 1 }]}
                onPress={() => setEtape('recapitulatif')}
              >
                <Text style={styles.btnSuivantTexte}>Suivant →</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Étape 5 : Récapitulatif + GPS + Envoi ───────────────────── */}
        {etape === 'recapitulatif' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitre}>5 / 5 — Récapitulatif</Text>

            {/* GPS */}
            <View style={styles.gpsCard}>
              <Text style={styles.gpsLabel}>📍 Position GPS</Text>
              {gpsEnChargement ? (
                <ActivityIndicator color="#2563eb" />
              ) : coordonnees ? (
                <>
                  <Text style={styles.gpsValeur}>
                    {coordonnees.latitude.toFixed(6)}, {coordonnees.longitude.toFixed(6)}
                  </Text>
                  {coordonnees.precisionMetres !== null && (
                    <Text style={styles.gpsPrecision}>
                      Précision : ±{Math.round(coordonnees.precisionMetres ?? 0)} m
                    </Text>
                  )}
                </>
              ) : (
                <View>
                  <Text style={styles.gpsErreur}>{erreurGps || 'GPS indisponible'}</Text>
                  <TouchableOpacity onPress={rafraichirPosition} style={styles.btnGpsRetry}>
                    <Text style={styles.btnGpsRetryText}>Réessayer</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {/* Résumé */}
            <View style={styles.resumeCard}>
              <Text style={styles.resumeRow}>
                🏭 Source : {entrepots.find((e) => e.id === entrepotSourceId)?.nom ?? entrepotSourceId}
              </Text>
              <Text style={styles.resumeRow}>
                🏪 Destination : {entrepots.find((e) => e.id === entrepotDestinationId)?.nom ?? entrepotDestinationId}
              </Text>
              <Text style={styles.resumeRow}>
                📦 Lot / Produits : {referenceLot || produitIdsSaisis}
              </Text>
              <Text style={styles.resumeRow}>
                📷 Photos chargement : {photosChargement.length}
              </Text>
              <Text style={styles.resumeRow}>
                📄 Bon d'enlèvement : {photoBonEnlevement ? '✅ oui' : '— non'}
              </Text>
            </View>

            {!coordonnees && (
              <Text style={styles.avertissementGps}>
                ⚠️ Le GPS est requis pour déclarer le départ.
              </Text>
            )}

            <View style={styles.navRow}>
              <TouchableOpacity style={styles.btnRetour} onPress={() => setEtape('photo_bon')}>
                <Text style={styles.btnRetourTexte}>← Retour</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.btnSoumettre,
                  { flex: 1 },
                  (!peutSoumettre || soumissionEnCours) && styles.btnDesactive,
                ]}
                onPress={declarerDepart}
                disabled={!peutSoumettre || soumissionEnCours}
              >
                {soumissionEnCours ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={styles.btnSoumettreTexte}>🚚 Déclarer le départ</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Modal caméra (photos chargement ou bon d'enlèvement) */}
      <CameraPreuveModal
        visible={cameraVisible}
        photos={cameraContexte === 'chargement' ? photosChargement : photoBonEnlevement ? [photoBonEnlevement] : []}
        onChangePhotos={surChangementPhotos}
        onClose={() => setCameraVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a' },
  centered: { justifyContent: 'center', alignItems: 'center' },

  // En-tête
  header: {
    paddingTop: 52,
    paddingHorizontal: 20,
    paddingBottom: 12,
    backgroundColor: '#1e293b',
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  headerTitle: { color: '#f1f5f9', fontSize: 18, fontWeight: '700' },
  etapesBarre: { flexDirection: 'row', marginTop: 10, gap: 6 },
  etapeDot: {
    width: 32,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#334155',
  },
  etapeDotActive: { backgroundColor: '#2563eb' },
  etapeDotDone: { backgroundColor: '#059669' },

  // Corps
  corps: { flex: 1 },
  section: { padding: 20 },
  sectionTitre: { color: '#f1f5f9', fontSize: 16, fontWeight: '700', marginBottom: 16 },
  sousTitre: { color: '#94a3b8', fontSize: 13, marginBottom: 16, lineHeight: 20 },

  // Labels
  label: { color: '#cbd5e1', fontSize: 13, fontWeight: '600', marginBottom: 6 },

  // Input
  input: {
    backgroundColor: '#1e293b',
    color: '#f1f5f9',
    borderRadius: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 12,
    fontSize: 14,
  },

  // Séparateur
  ouSeparateur: {
    color: '#475569',
    textAlign: 'center',
    fontSize: 13,
    marginVertical: 10,
    fontWeight: '600',
  },

  // Entrepôt cards
  entrepotCard: {
    backgroundColor: '#1e293b',
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1.5,
    borderColor: '#334155',
  },
  entrepotCardSelected: { borderColor: '#2563eb', backgroundColor: '#1e3a5f' },
  entrepotNom: { color: '#f1f5f9', fontWeight: '700', fontSize: 14 },
  entrepotLieu: { color: '#94a3b8', fontSize: 12, marginTop: 4 },

  // Boutons navigation
  navRow: { flexDirection: 'row', gap: 10, marginTop: 20 },
  btnSuivant: {
    backgroundColor: '#2563eb',
    borderRadius: 10,
    padding: 14,
    alignItems: 'center',
  },
  btnSuivantTexte: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  btnRetour: {
    backgroundColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnRetourTexte: { color: '#94a3b8', fontWeight: '600' },
  btnDesactive: { opacity: 0.4 },

  // Bouton caméra
  btnCamera: {
    backgroundColor: '#1e293b',
    borderWidth: 2,
    borderColor: '#2563eb',
    borderStyle: 'dashed',
    borderRadius: 10,
    padding: 20,
    alignItems: 'center',
    marginBottom: 12,
  },
  btnCameraTexte: { color: '#93c5fd', fontWeight: '700', fontSize: 15 },
  compteurPhotos: { color: '#34d399', textAlign: 'center', marginBottom: 8, fontWeight: '600' },

  // GPS
  gpsCard: {
    backgroundColor: '#1e293b',
    borderRadius: 10,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#334155',
  },
  gpsLabel: { color: '#94a3b8', fontSize: 12, fontWeight: '600', marginBottom: 6 },
  gpsValeur: { color: '#34d399', fontSize: 14, fontWeight: '700' },
  gpsPrecision: { color: '#64748b', fontSize: 11, marginTop: 4 },
  gpsErreur: { color: '#f87171', fontSize: 13 },
  btnGpsRetry: {
    marginTop: 8,
    backgroundColor: '#374151',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  btnGpsRetryText: { color: '#93c5fd', fontSize: 12, fontWeight: '600' },
  avertissementGps: { color: '#fbbf24', textAlign: 'center', marginBottom: 12, fontSize: 13 },

  // Résumé
  resumeCard: {
    backgroundColor: '#1e293b',
    borderRadius: 10,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 8,
  },
  resumeRow: { color: '#e2e8f0', fontSize: 13 },

  // Bouton soumission
  btnSoumettre: {
    backgroundColor: '#059669',
    borderRadius: 10,
    padding: 14,
    alignItems: 'center',
  },
  btnSoumettreTexte: { color: '#ffffff', fontWeight: '700', fontSize: 15 },

  // Succès
  successCard: {
    backgroundColor: '#1e293b',
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    margin: 24,
    borderWidth: 1,
    borderColor: '#059669',
  },
  successIcon: { fontSize: 48, marginBottom: 12 },
  successTitle: { color: '#34d399', fontSize: 22, fontWeight: '800', marginBottom: 8 },
  successSubtitle: { color: '#94a3b8', fontSize: 14, textAlign: 'center', marginBottom: 8 },
  successId: { color: '#475569', fontSize: 12, marginBottom: 20 },
  newTransferBtn: {
    backgroundColor: '#2563eb',
    borderRadius: 10,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  newTransferBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
});
