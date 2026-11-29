import React, { useState, useEffect, useCallback } from 'react';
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
  TransfertEnTransitItem,
  RecevoirTransfertPayload,
  ResultatReceptionBrouillon,
} from '../services/transfers.api';

type EtapeReception =
  | 'selection_transfert'
  | 'scan_et_quantite'
  | 'photos_dechargement'
  | 'recapitulatif';

/**
 * Écran mobile de déclaration de réception de transfert (Tâche 8.3).
 *
 * Permet à l'agent destinataire de :
 *  1. Sélectionner le transfert en transit attendu
 *  2. Scanner ou saisir les numéros de série / codes QR reçus et compter la quantité physique
 *  3. Photographier le déchargement (≥ 1 photo obligatoire)
 *  4. Consigner les coordonnées GPS automatiques et soumettre en statut « reception_brouillon »
 *     (quantité de déduction enregistrée en brouillon sans impacter le stock définitif).
 */
export function TransfertReceptionScreen() {
  // ── GPS ──────────────────────────────────────────────────────────────────
  const { coordonnees, enChargement: gpsEnChargement, erreur: erreurGps, rafraichirPosition } =
    useGeolocation();

  // ── Étape active ─────────────────────────────────────────────────────────
  const [etape, setEtape] = useState<EtapeReception>('selection_transfert');

  // ── Transferts en transit ────────────────────────────────────────────────
  const [transferts, setTransferts] = useState<TransfertEnTransitItem[]>([]);
  const [chargementTransferts, setChargementTransferts] = useState(false);
  const [transfertSelectionne, setTransfertSelectionne] = useState<TransfertEnTransitItem | null>(null);

  // ── Saisie / Scan des QR codes ───────────────────────────────────────────
  const [codesScannes, setCodesScannes] = useState<string[]>([]);
  const [codeSaisie, setCodeSaisie] = useState('');
  const [quantitePhysique, setQuantitePhysique] = useState<number>(0);

  // ── Photos de déchargement ───────────────────────────────────────────────
  const [photosDechargement, setPhotosDechargement] = useState<PhotoPreuveItem[]>([]);
  const [cameraVisible, setCameraVisible] = useState(false);

  // ── Soumission ───────────────────────────────────────────────────────────
  const [soumissionEnCours, setSoumissionEnCours] = useState(false);
  const [resultat, setResultat] = useState<ResultatReceptionBrouillon | null>(null);

  // ─── Chargement des transferts en transit ────────────────────────────────
  const chargerTransferts = useCallback(async () => {
    setChargementTransferts(true);
    try {
      const liste = await transfersApi.listerEnTransit();
      setTransferts(liste);
    } catch {
      Alert.alert('Erreur', 'Impossible de charger la liste des transferts en transit.');
    } finally {
      setChargementTransferts(false);
    }
  }, []);

  useEffect(() => {
    chargerTransferts();
  }, [chargerTransferts]);

  // ─── Sélection d'un transfert ────────────────────────────────────────────
  const choisirTransfert = (t: TransfertEnTransitItem) => {
    setTransfertSelectionne(t);
    // Pré-remplir la quantité attendue par défaut
    setQuantitePhysique(t.quantite_expediee || (t.produits ? t.produits.length : 1));
    setEtape('scan_et_quantite');
  };

  // ─── Ajout d'un code QR scanné/saisi ──────────────────────────────────────
  const ajouterCodeQr = () => {
    const nettoye = codeSaisie.trim();
    if (!nettoye) return;
    if (!codesScannes.includes(nettoye)) {
      const nouveaux = [...codesScannes, nettoye];
      setCodesScannes(nouveaux);
      setQuantitePhysique(Math.max(quantitePhysique, nouveaux.length));
    }
    setCodeSaisie('');
  };

  const supprimerCode = (code: string) => {
    setCodesScannes(codesScannes.filter((c) => c !== code));
  };

  // ─── Validation ──────────────────────────────────────────────────────────
  const peutSoumettre =
    transfertSelectionne !== null &&
    quantitePhysique > 0 &&
    photosDechargement.length >= 1 &&
    coordonnees !== null;

  // ─── Soumission ──────────────────────────────────────────────────────────
  const soumettreReception = async () => {
    if (!peutSoumettre || !coordonnees || !transfertSelectionne) return;
    setSoumissionEnCours(true);

    try {
      const payload: RecevoirTransfertPayload = {
        transfert_id: transfertSelectionne.id,
        quantite_recue: quantitePhysique,
        codes_qr_scannes: codesScannes.length > 0 ? codesScannes : undefined,
        latitude_reception: coordonnees.latitude,
        longitude_reception: coordonnees.longitude,
        date_reception: new Date().toISOString(),
      };

      const res = await transfersApi.recevoir(payload, photosDechargement);
      setResultat(res);
    } catch (err: any) {
      Alert.alert('Erreur réception', err.message || 'Une erreur est survenue.');
    } finally {
      setSoumissionEnCours(false);
    }
  };

  // ─── Réinitialisation ────────────────────────────────────────────────────
  const reinitialiser = () => {
    setTransfertSelectionne(null);
    setCodesScannes([]);
    setCodeSaisie('');
    setQuantitePhysique(0);
    setPhotosDechargement([]);
    setResultat(null);
    setEtape('selection_transfert');
    chargerTransferts();
  };

  // ─── Vue succès ──────────────────────────────────────────────────────────
  if (resultat) {
    return (
      <View style={[styles.container, styles.centered]}>
        <View style={styles.successCard}>
          <Text style={styles.successIcon}>📦</Text>
          <Text style={styles.successTitle}>Réception enregistrée en Brouillon</Text>
          <Text style={styles.successSubtitle}>
            Statut : « reception_brouillon »{'\n'}
            Quantité reçue : {resultat.quantite_recue} foyer(s){'\n'}
            Quantité de déduction brouillon : {resultat.quantite_brouillon_deduction} unité(s)
          </Text>
          <View style={styles.badgeInfo}>
            <Text style={styles.badgeInfoTexte}>
              ℹ️ Le stock définitif de l'entrepôt n'est pas encore impacté.
            </Text>
          </View>
          <TouchableOpacity style={styles.btnAction} onPress={reinitialiser}>
            <Text style={styles.btnActionTexte}>Nouvelle réception</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* En-tête */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Réception de transfert</Text>
        <View style={styles.etapesBarre}>
          {(['selection_transfert', 'scan_et_quantite', 'photos_dechargement', 'recapitulatif'] as EtapeReception[]).map(
            (e, i) => (
              <View
                key={e}
                style={[
                  styles.etapeDot,
                  etape === e && styles.etapeDotActive,
                  ['selection_transfert', 'scan_et_quantite', 'photos_dechargement', 'recapitulatif'].indexOf(etape) > i &&
                    styles.etapeDotDone,
                ]}
              />
            ),
          )}
        </View>
      </View>

      <ScrollView style={styles.corps} contentContainerStyle={{ paddingBottom: 32 }}>
        {/* ── Étape 1 : Sélection du transfert en transit ───────────── */}
        {etape === 'selection_transfert' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitre}>1 / 4 — Dossier de transfert attendu</Text>
            <Text style={styles.sousTitre}>
              Sélectionnez l'expédition actuellement en transit à réceptionner.
            </Text>

            {chargementTransferts ? (
              <ActivityIndicator color="#2563eb" style={{ marginVertical: 20 }} />
            ) : transferts.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyCardIcon}>🚚</Text>
                <Text style={styles.emptyCardTexte}>
                  Aucun transfert en transit trouvé.
                </Text>
                <TouchableOpacity style={styles.btnActualiser} onPress={chargerTransferts}>
                  <Text style={styles.btnActualiserTexte}>Actualiser</Text>
                </TouchableOpacity>
              </View>
            ) : (
              transferts.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  style={[
                    styles.cardTransfert,
                    transfertSelectionne?.id === t.id && styles.cardTransfertActive,
                  ]}
                  onPress={() => choisirTransfert(t)}
                >
                  <View style={styles.cardTransfertHeader}>
                    <Text style={styles.cardTransfertRef}>
                      Transfert #{t.id.slice(-6).toUpperCase()}
                    </Text>
                    <View style={styles.badgeTransit}>
                      <Text style={styles.badgeTransitTexte}>En transit</Text>
                    </View>
                  </View>
                  <Text style={styles.cardTransfertTrajet}>
                    {t.entrepotSource?.nom || 'Source inconnue'} ➔ {t.entrepotDestination?.nom || 'Destination'}
                  </Text>
                  <Text style={styles.cardTransfertMeta}>
                    Expédié : {t.quantite_expediee} unité(s)
                    {t.date_expedition ? ` · ${new Date(t.date_expedition).toLocaleDateString('fr-FR')}` : ''}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </View>
        )}

        {/* ── Étape 2 : Scan QR & Saisie de la quantité physique ─────── */}
        {etape === 'scan_et_quantite' && transfertSelectionne && (
          <View style={styles.section}>
            <Text style={styles.sectionTitre}>2 / 4 — Contrôle physique & scan</Text>
            <Text style={styles.sousTitre}>
              Expédition attendue : #{transfertSelectionne.id.slice(-6).toUpperCase()} ({transfertSelectionne.quantite_expediee} unités expédiées).
            </Text>

            {/* Quantité constatée */}
            <Text style={styles.label}>Quantité physique effectivement constatée :</Text>
            <View style={styles.quantiteRow}>
              <TouchableOpacity
                style={styles.btnCompteur}
                onPress={() => setQuantitePhysique(Math.max(1, quantitePhysique - 1))}
              >
                <Text style={styles.btnCompteurTexte}>-</Text>
              </TouchableOpacity>
              <TextInput
                style={styles.quantiteInput}
                keyboardType="numeric"
                value={String(quantitePhysique)}
                onChangeText={(val) => setQuantitePhysique(parseInt(val, 10) || 0)}
              />
              <TouchableOpacity
                style={styles.btnCompteur}
                onPress={() => setQuantitePhysique(quantitePhysique + 1)}
              >
                <Text style={styles.btnCompteurTexte}>+</Text>
              </TouchableOpacity>
            </View>

            {/* Scan / saisie de codes QR */}
            <Text style={[styles.label, { marginTop: 16 }]}>Scanner ou saisir les codes QR reçus :</Text>
            <View style={styles.inputAvecBouton}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                placeholder="N° de série ou code QR scanné"
                placeholderTextColor="#64748b"
                value={codeSaisie}
                onChangeText={setCodeSaisie}
                onSubmitEditing={ajouterCodeQr}
              />
              <TouchableOpacity style={styles.btnAjouterCode} onPress={ajouterCodeQr}>
                <Text style={styles.btnAjouterCodeTexte}>Ajouter</Text>
              </TouchableOpacity>
            </View>

            {codesScannes.length > 0 && (
              <View style={styles.listeCodes}>
                <Text style={styles.listeCodesTitre}>
                  Codes identifiés ({codesScannes.length}) :
                </Text>
                <View style={styles.tagsContainer}>
                  {codesScannes.map((c) => (
                    <View key={c} style={styles.tagCode}>
                      <Text style={styles.tagCodeTexte}>{c}</Text>
                      <TouchableOpacity onPress={() => supprimerCode(c)}>
                        <Text style={styles.tagCodeSuppr}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              </View>
            )}

            <View style={styles.navRow}>
              <TouchableOpacity style={styles.btnRetour} onPress={() => setEtape('selection_transfert')}>
                <Text style={styles.btnRetourTexte}>← Retour</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btnSuivant, { flex: 1 }, quantitePhysique <= 0 && styles.btnDesactive]}
                onPress={() => setEtape('photos_dechargement')}
                disabled={quantitePhysique <= 0}
              >
                <Text style={styles.btnSuivantTexte}>Suivant →</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Étape 3 : Photos du déchargement ───────────────────────── */}
        {etape === 'photos_dechargement' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitre}>3 / 4 — Photos du déchargement</Text>
            <Text style={styles.sousTitre}>
              Photographiez les palettes ou colis au déchargement à l'arrivée (≥ 1 photo obligatoire).
            </Text>

            <TouchableOpacity style={styles.btnCamera} onPress={() => setCameraVisible(true)}>
              <Text style={styles.btnCameraTexte}>📷 Photographier le déchargement</Text>
            </TouchableOpacity>

            {photosDechargement.length > 0 && (
              <Text style={styles.compteurPhotos}>
                {photosDechargement.length} photo(s) capturée(s) ✅
              </Text>
            )}

            <View style={styles.navRow}>
              <TouchableOpacity style={styles.btnRetour} onPress={() => setEtape('scan_et_quantite')}>
                <Text style={styles.btnRetourTexte}>← Retour</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.btnSuivant,
                  { flex: 1 },
                  photosDechargement.length === 0 && styles.btnDesactive,
                ]}
                onPress={() => setEtape('recapitulatif')}
                disabled={photosDechargement.length === 0}
              >
                <Text style={styles.btnSuivantTexte}>Suivant →</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Étape 4 : Récapitulatif + GPS + Soumission ─────────────── */}
        {etape === 'recapitulatif' && transfertSelectionne && (
          <View style={styles.section}>
            <Text style={styles.sectionTitre}>4 / 4 — Récapitulatif de réception</Text>

            {/* GPS */}
            <View style={styles.gpsCard}>
              <Text style={styles.gpsLabel}>📍 Position GPS du lieu de réception</Text>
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
                  <Text style={styles.gpsErreur}>{erreurGps || 'Signal GPS introuvable'}</Text>
                  <TouchableOpacity onPress={rafraichirPosition} style={styles.btnGpsRetry}>
                    <Text style={styles.btnGpsRetryText}>Réessayer</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {/* Synthèse */}
            <View style={styles.resumeCard}>
              <Text style={styles.resumeRow}>
                🚚 Transfert : #{transfertSelectionne.id.slice(-6).toUpperCase()}
              </Text>
              <Text style={styles.resumeRow}>
                🏭 Expédié de : {transfertSelectionne.entrepotSource?.nom || 'N/A'}
              </Text>
              <Text style={styles.resumeRow}>
                🏪 Arrivé à : {transfertSelectionne.entrepotDestination?.nom || 'N/A'}
              </Text>
              <Text style={styles.resumeRow}>
                📊 Quantité constatée : {quantitePhysique} foyer(s)
              </Text>
              <Text style={styles.resumeRow}>
                📷 Photos déchargement : {photosDechargement.length}
              </Text>
              <Text style={styles.resumeRow}>
                🏷️ Équipements scannés : {codesScannes.length}
              </Text>
            </View>

            <View style={styles.badgeInfo}>
              <Text style={styles.badgeInfoTexte}>
                ℹ️ Cette déclaration placera la quantité en déduction « brouillon ». Le stock définitif sera mis à jour à la validation finale.
              </Text>
            </View>

            {!coordonnees && (
              <Text style={styles.avertissementGps}>
                ⚠️ Les coordonnées GPS sont obligatoires pour valider la réception.
              </Text>
            )}

            <View style={styles.navRow}>
              <TouchableOpacity style={styles.btnRetour} onPress={() => setEtape('photos_dechargement')}>
                <Text style={styles.btnRetourTexte}>← Retour</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.btnSoumettre,
                  { flex: 1 },
                  (!peutSoumettre || soumissionEnCours) && styles.btnDesactive,
                ]}
                onPress={soumettreReception}
                disabled={!peutSoumettre || soumissionEnCours}
              >
                {soumissionEnCours ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={styles.btnSoumettreTexte}>📥 Valider la réception brouillon</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Modal Caméra */}
      <CameraPreuveModal
        visible={cameraVisible}
        photos={photosDechargement}
        onChangePhotos={setPhotosDechargement}
        onClose={() => setCameraVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a' },
  centered: { justifyContent: 'center', alignItems: 'center' },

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
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#334155',
  },
  etapeDotActive: { backgroundColor: '#2563eb' },
  etapeDotDone: { backgroundColor: '#059669' },

  corps: { flex: 1 },
  section: { padding: 20 },
  sectionTitre: { color: '#f1f5f9', fontSize: 16, fontWeight: '700', marginBottom: 6 },
  sousTitre: { color: '#94a3b8', fontSize: 13, marginBottom: 16, lineHeight: 20 },
  label: { color: '#cbd5e1', fontSize: 13, fontWeight: '600', marginBottom: 8 },

  input: {
    backgroundColor: '#1e293b',
    color: '#f1f5f9',
    borderRadius: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: '#334155',
    fontSize: 14,
  },
  inputAvecBouton: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  btnAjouterCode: {
    backgroundColor: '#2563eb',
    borderRadius: 8,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnAjouterCodeTexte: { color: '#ffffff', fontWeight: '700' },

  quantiteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  btnCompteur: {
    backgroundColor: '#334155',
    width: 48,
    height: 48,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnCompteurTexte: { color: '#ffffff', fontSize: 24, fontWeight: '700' },
  quantiteInput: {
    backgroundColor: '#1e293b',
    color: '#34d399',
    borderRadius: 8,
    width: 100,
    height: 48,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '800',
    borderWidth: 1,
    borderColor: '#334155',
  },

  listeCodes: {
    backgroundColor: '#1e293b',
    borderRadius: 8,
    padding: 12,
    marginTop: 8,
  },
  listeCodesTitre: { color: '#94a3b8', fontSize: 12, marginBottom: 8 },
  tagsContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tagCode: {
    flexDirection: 'row',
    backgroundColor: '#334155',
    borderRadius: 6,
    paddingVertical: 4,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 6,
  },
  tagCodeTexte: { color: '#f1f5f9', fontSize: 12 },
  tagCodeSuppr: { color: '#f87171', fontSize: 12, fontWeight: '700' },

  cardTransfert: {
    backgroundColor: '#1e293b',
    borderRadius: 10,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: '#334155',
  },
  cardTransfertActive: { borderColor: '#2563eb', backgroundColor: '#1e3a5f' },
  cardTransfertHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  cardTransfertRef: { color: '#f1f5f9', fontWeight: '700', fontSize: 15 },
  badgeTransit: {
    backgroundColor: '#d97706',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeTransitTexte: { color: '#ffffff', fontSize: 11, fontWeight: '700' },
  cardTransfertTrajet: { color: '#cbd5e1', fontSize: 13, marginBottom: 4 },
  cardTransfertMeta: { color: '#94a3b8', fontSize: 12 },

  emptyCard: {
    backgroundColor: '#1e293b',
    borderRadius: 10,
    padding: 24,
    alignItems: 'center',
    marginVertical: 12,
  },
  emptyCardIcon: { fontSize: 36, marginBottom: 8 },
  emptyCardTexte: { color: '#94a3b8', fontSize: 14, marginBottom: 12 },
  btnActualiser: {
    backgroundColor: '#2563eb',
    borderRadius: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  btnActualiserTexte: { color: '#ffffff', fontWeight: '600', fontSize: 13 },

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

  badgeInfo: {
    backgroundColor: '#1e293b',
    borderColor: '#0284c7',
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  badgeInfoTexte: { color: '#7dd3fc', fontSize: 12, lineHeight: 18 },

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
  btnSoumettre: {
    backgroundColor: '#059669',
    borderRadius: 10,
    padding: 14,
    alignItems: 'center',
  },
  btnSoumettreTexte: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  btnDesactive: { opacity: 0.4 },

  successCard: {
    backgroundColor: '#1e293b',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    margin: 20,
    borderWidth: 1,
    borderColor: '#059669',
  },
  successIcon: { fontSize: 44, marginBottom: 12 },
  successTitle: { color: '#34d399', fontSize: 20, fontWeight: '800', textAlign: 'center', marginBottom: 12 },
  successSubtitle: { color: '#94a3b8', fontSize: 13, textAlign: 'center', lineHeight: 20, marginBottom: 16 },
  btnAction: {
    backgroundColor: '#2563eb',
    borderRadius: 10,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  btnActionTexte: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
});
