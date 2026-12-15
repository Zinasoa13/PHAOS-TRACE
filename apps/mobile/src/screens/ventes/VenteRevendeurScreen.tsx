import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  type RevendeurExistantItem,
} from '../../services/ventes.api';
import { compresserImages } from '../../utils/imageCompression';
import { ScanProduitInline } from '../../components/produit/ScanProduitInline';
import { FicheProduitMini } from '../../components/produit/FicheProduitMini';
import {
  ajouterNumeroSerie,
  avertissementVenteEnStock,
  separerNumerosSerie,
} from '../../components/produit/numerosSerie';
import { SkeletonListe } from '../../components/ui/Skeleton';

const MOYENS_PAIEMENT: Array<{ value: MoyenPaiementVente; label: string }> = [
  { value: 'ESPECES', label: 'Espèces' },
  { value: 'ARGENT_MOBILE', label: 'Argent Mobile' },
  { value: 'VIREMENT', label: 'Virement' },
];

type ModeRevendeur = 'existant' | 'nouveau';

/** Compare deux numéros sur leurs 9 derniers chiffres (034…, +26134…, espaces). */
function cleTelephone(valeur: string): string {
  return valeur.replace(/\D/g, '').slice(-9);
}

function normaliserRecherche(valeur: string): string {
  return valeur
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export const VenteRevendeurScreen: React.FC = () => {
  const {
    coordonnees,
    enChargement: gpsLoading,
    erreur: gpsError,
    rafraichirPosition,
  } = useGeolocation();

  const [revendeurs, setRevendeurs] = useState<RevendeurExistantItem[]>([]);
  const [chargementRevendeurs, setChargementRevendeurs] = useState(true);
  const [erreurRevendeurs, setErreurRevendeurs] = useState<string | null>(null);
  const [modeRevendeur, setModeRevendeur] = useState<ModeRevendeur>('existant');
  const [recherche, setRecherche] = useState('');
  const [revendeurSelectionne, setRevendeurSelectionne] =
    useState<RevendeurExistantItem | null>(null);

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

  const chargerRevendeurs = useCallback(async () => {
    setChargementRevendeurs(true);
    setErreurRevendeurs(null);
    try {
      const liste = await ventesApi.listerRevendeursExistants();
      setRevendeurs(liste);
      return liste;
    } catch (err: unknown) {
      setErreurRevendeurs(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les revendeurs existants.',
      );
      return [];
    } finally {
      setChargementRevendeurs(false);
    }
  }, []);

  useEffect(() => {
    void chargerRevendeurs().then((liste) => {
      if (liste.length === 0) setModeRevendeur('nouveau');
    });
  }, [chargerRevendeurs]);

  const revendeursFiltres = useMemo(() => {
    const terme = normaliserRecherche(recherche);
    const termeTel = cleTelephone(recherche);
    const liste = terme
      ? revendeurs.filter(
          (r) =>
            normaliserRecherche(r.nom).includes(terme) ||
            normaliserRecherche(r.adresse_village_fokontany).includes(terme) ||
            normaliserRecherche(r.region).includes(terme) ||
            (termeTel.length >= 3 && cleTelephone(r.telephone).includes(termeTel)),
        )
      : revendeurs;
    return liste.slice(0, 50);
  }, [recherche, revendeurs]);

  // En saisie libre, signale un revendeur déjà enregistré avec ce numéro.
  const revendeurMemeTelephone = useMemo(() => {
    const cle = cleTelephone(telephone);
    if (modeRevendeur !== 'nouveau' || cle.length < 9) return null;
    return revendeurs.find((r) => cleTelephone(r.telephone) === cle) ?? null;
  }, [modeRevendeur, revendeurs, telephone]);

  const selectionnerRevendeur = (revendeur: RevendeurExistantItem) => {
    setModeRevendeur('existant');
    setRevendeurSelectionne(revendeur);
    setNomAcheteur(revendeur.nom);
    setTelephone(revendeur.telephone);
    setAdresse(revendeur.adresse_village_fokontany);
    setRegion(revendeur.region);
    setErreur(null);
  };

  const changerMode = (mode: ModeRevendeur) => {
    setModeRevendeur(mode);
    setRevendeurSelectionne(null);
    setRecherche('');
    setNomAcheteur('');
    setTelephone('');
    setAdresse('');
    setRegion('');
  };

  const handleSoumettre = async () => {
    setErreur(null);
    if (modeRevendeur === 'existant' && !revendeurSelectionne) {
      setErreur(
        'Sélectionnez un revendeur existant ou passez en « Nouveau revendeur ».',
      );
      return;
    }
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

    const numerosSerie = separerNumerosSerie(numerosSerieText);

    setSubmitting(true);
    try {
      const compressees = await compresserImages(photos);
      const res = await ventesApi.creerVenteRevendeur({
        revendeur_id: revendeurSelectionne?.id,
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
      setRevendeurSelectionne(null);
      setRecherche('');
      setModeRevendeur('existant');
      void chargerRevendeurs();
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
        Sélectionnez un revendeur déjà enregistré ou créez-en un nouveau. Pour
        un nouveau revendeur, un compte avec code PIN est créé à la validation.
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
        <Text style={styles.sectionTitle}>1. Revendeur</Text>
        <View style={styles.chipRow}>
          {(
            [
              { value: 'existant', label: `Revendeur existant (${revendeurs.length})` },
              { value: 'nouveau', label: 'Nouveau revendeur' },
            ] as Array<{ value: ModeRevendeur; label: string }>
          ).map((option) => (
            <TouchableOpacity
              key={option.value}
              onPress={() => changerMode(option.value)}
              style={[
                styles.chip,
                modeRevendeur === option.value && styles.chipActive,
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  modeRevendeur === option.value && styles.chipTextActive,
                ]}
              >
                {option.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {modeRevendeur === 'existant' ? (
          <>
            <TextInput
              style={styles.input}
              value={recherche}
              onChangeText={setRecherche}
              placeholder="Rechercher : nom, téléphone, village, région"
            />
            {chargementRevendeurs ? (
              <SkeletonListe lignes={4} sousLignes={1} avatar libelle="Chargement des revendeurs" />
            ) : erreurRevendeurs ? (
              <View style={{ gap: 4 }}>
                <Text style={styles.errorText}>{erreurRevendeurs}</Text>
                <TouchableOpacity onPress={() => void chargerRevendeurs()}>
                  <Text style={styles.link}>Réessayer</Text>
                </TouchableOpacity>
              </View>
            ) : revendeursFiltres.length === 0 ? (
              <Text style={styles.muted}>
                {revendeurs.length === 0
                  ? 'Aucun revendeur enregistré pour le moment.'
                  : 'Aucun revendeur ne correspond à la recherche.'}
              </Text>
            ) : (
              revendeursFiltres.map((r) => {
                const coche = revendeurSelectionne?.id === r.id;
                return (
                  <TouchableOpacity
                    key={r.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: coche }}
                    style={[styles.revendeurItem, coche && styles.revendeurItemActif]}
                    onPress={() =>
                      coche
                        ? setRevendeurSelectionne(null)
                        : selectionnerRevendeur(r)
                    }
                  >
                    <View style={[styles.checkbox, coche && styles.checkboxActif]}>
                      {coche ? <Text style={styles.checkboxCoche}>✓</Text> : null}
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.selectionNom}>{r.nom}</Text>
                      <Text style={styles.revendeurInfo}>
                        {r.telephone || 'Téléphone non renseigné'}
                        {r.region ? ` · ${r.region}` : ''}
                      </Text>
                      <Text style={styles.revendeurInfo}>
                        {r.adresse_village_fokontany || 'Adresse non renseignée'} ·{' '}
                        {r.nombre_ventes} vente(s)
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}

            {revendeurSelectionne ? (
              <View style={styles.selectionBox}>
                <Text style={styles.selectionNom}>
                  Revendeur sélectionné : {revendeurSelectionne.nom}
                </Text>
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
            ) : null}
          </>
        ) : (
        <>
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
        {revendeurMemeTelephone ? (
          <View style={styles.warningBox}>
            <Text style={styles.warningText}>
              Ce numéro appartient déjà au revendeur «{' '}
              {revendeurMemeTelephone.nom} » (
              {revendeurMemeTelephone.nombre_ventes} vente(s)). La vente lui
              sera rattachée, aucun nouveau compte ne sera créé.
            </Text>
            <TouchableOpacity
              onPress={() => selectionnerRevendeur(revendeurMemeTelephone)}
            >
              <Text style={styles.link}>Sélectionner ce revendeur</Text>
            </TouchableOpacity>
          </View>
        ) : null}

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
        </>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>2. Produits & Paiement</Text>
        <Text style={styles.label}>
          Numéros de série des foyers (séparés par virgule ou retour à la ligne)
        </Text>
        <ScanProduitInline
          libelle="Scanner le QR code d’un foyer"
          onNumeroSerie={(numero) =>
            setNumerosSerieText((texte) => ajouterNumeroSerie(texte, numero))
          }
        />
        <TextInput
          style={[styles.input, styles.textArea]}
          multiline
          value={numerosSerieText}
          onChangeText={setNumerosSerieText}
          placeholder="ex: PT-002-000077, PT-002-000078"
        />
        {separerNumerosSerie(numerosSerieText).map((numero) => (
          <FicheProduitMini
            key={numero}
            numeroSerie={numero}
            avertissement={avertissementVenteEnStock}
          />
        ))}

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
  selectionBox: { backgroundColor: '#FFF7ED', borderColor: '#FDBA74', borderWidth: 1, borderRadius: 10, padding: 12, gap: 2 },
  selectionNom: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  selectionInfo: { fontSize: 13, color: '#475569' },
  revendeurItem: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, padding: 10, backgroundColor: '#F8FAFC' },
  revendeurItemActif: { borderColor: '#EA580C', backgroundColor: '#FFF7ED' },
  checkbox: { width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: '#94A3B8', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  checkboxActif: { borderColor: '#EA580C', backgroundColor: '#EA580C' },
  checkboxCoche: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', lineHeight: 16 },
  revendeurInfo: { fontSize: 12, color: '#64748B' },
  warningBox: { backgroundColor: '#FFFBEB', borderColor: '#FCD34D', borderWidth: 1, borderRadius: 8, padding: 10, gap: 4 },
  warningText: { color: '#92400E', fontSize: 12 },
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
