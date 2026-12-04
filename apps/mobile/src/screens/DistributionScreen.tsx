import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CameraPreuveModal, type PhotoPreuveItem } from '../components/CameraPreuveModal';
import SyncStatusBanner from '../components/SyncStatusBanner';
import { distributionsApi, type CanalDistribution, type CreationDistribution, type MenageMobileOption, type ProjetMobileOption } from '../services/distributions.api';
import { produitsApi, type Produit } from '../services/produits.api';

interface DistributionScreenProps {
  route?: { params?: { productId?: string; numeroSerie?: string; modele?: string } };
  navigation?: {
    navigate: (route: 'ScannerQr', params?: { mode?: 'distribution' }) => void;
    goBack?: () => void;
  };
}

export default function DistributionScreen({ route, navigation }: DistributionScreenProps = {}) {
  const routeParams = useLocalSearchParams<{
    productId?: string;
    numeroSerie?: string;
    modele?: string;
  }>();
  const router = useRouter();
  const [coordonnees, setCoordonnees] = useState<{ latitude: number; longitude: number; precisionGps?: number | null } | null>(null);
  const [gpsEnCours, setGpsEnCours] = useState(true);
  const [erreurGps, setErreurGps] = useState('');
  const [canal, setCanal] = useState<CanalDistribution>('gratuit');
  const [projets, setProjets] = useState<ProjetMobileOption[]>([]);
  const [projetIdSelectionne, setProjetIdSelectionne] = useState<string>('');
  const [menages, setMenages] = useState<MenageMobileOption[]>([]);
  const [menageIdSelectionne, setMenageIdSelectionne] = useState<string>('');
  const [menagesEnCours, setMenagesEnCours] = useState(false);
  const [erreurMenages, setErreurMenages] = useState('');
  const [rechercheMenage, setRechercheMenage] = useState('');
  const [listeMenagesOuverte, setListeMenagesOuverte] = useState(false);
  const [produit, setProduit] = useState<Pick<Produit, 'id' | 'numero_serie' | 'modele' | 'codeQr'> | null>(null);
  const [rechercheSerie, setRechercheSerie] = useState('');
  const [produitsTrouves, setProduitsTrouves] = useState<Produit[]>([]);
  const [rechercheProduitEnCours, setRechercheProduitEnCours] = useState(false);
  const [erreurRechercheProduit, setErreurRechercheProduit] = useState('');
  const [prix, setPrix] = useState('');
  const [paiementAcquitte, setPaiementAcquitte] = useState(false);
  const [photos, setPhotos] = useState<PhotoPreuveItem[]>([]);
  const [cameraVisible, setCameraVisible] = useState(false);
  const [soumissionEnCours, setSoumissionEnCours] = useState(false);
  const [erreur, setErreur] = useState('');

  useEffect(() => {
    let actif = true;
    async function acquerirPosition() {
      setGpsEnCours(true);
      setErreurGps('');
      try {
        let { status } = await Location.getForegroundPermissionsAsync();
        if (status !== Location.PermissionStatus.GRANTED) {
          ({ status } = await Location.requestForegroundPermissionsAsync());
        }
        if (status !== Location.PermissionStatus.GRANTED) {
          throw new Error('Autorisez la localisation pour enregistrer le point de remise.');
        }
        const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        if (actif) {
          setCoordonnees({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            precisionGps: position.coords.accuracy,
          });
        }
      } catch (e) {
        if (actif) setErreurGps((e as Error).message || 'Impossible de récupérer la position GPS.');
      } finally {
        if (actif) setGpsEnCours(false);
      }
    }
    void acquerirPosition();
    return () => { actif = false; };
  }, []);

  useEffect(() => {
    let actif = true;
    void distributionsApi.listerProjets().then((liste) => {
      if (!actif) return;
      setProjets(liste);
      if (liste.length > 0) {
        setProjetIdSelectionne((prev) => prev || liste[0].id);
      }
    }).catch(() => undefined);
    return () => { actif = false; };
  }, []);

  useEffect(() => {
    let actif = true;
    setMenagesEnCours(true);
    setErreurMenages('');
    void distributionsApi
      .listerMenages()
      .then((liste) => {
        if (!actif) return;
        setMenages(liste);
      })
      .catch((e: unknown) => {
        if (actif) {
          setMenages([]);
          setErreurMenages(
            e instanceof Error ? e.message : 'Impossible de charger les ménages.',
          );
        }
      })
      .finally(() => {
        if (actif) setMenagesEnCours(false);
      });
    return () => { actif = false; };
  }, []);

  const projetSelectionne = projets.find((p) => p.id === projetIdSelectionne) || null;
  const menageSelectionne = menages.find((m) => m.id === menageIdSelectionne) || null;
  const menagesFiltres = menages.filter((menage) => {
    const filtre = rechercheMenage.trim().toLocaleLowerCase();
    if (!filtre) return true;
    return [
      menage.nom_complet,
      menage.nom_chef_menage,
      menage.cin,
      menage.telephone,
      menage.numero_serie,
      menage.localite,
      menage.commune,
      menage.district,
      menage.region,
    ].some((valeur) => valeur?.toLocaleLowerCase().includes(filtre));
  });
  const bailleurAssocie =
    projetSelectionne?.bailleur?.name ||
    projetSelectionne?.nom_bailleur ||
    projetSelectionne?.ministere?.name ||
    projetSelectionne?.nom_ministere ||
    'Programme terrain';

  const produitScanne = route?.params?.productId || routeParams.productId;
  const numeroSerieScanne = route?.params?.numeroSerie || routeParams.numeroSerie;
  const modeleScanne = route?.params?.modele || routeParams.modele;
  useEffect(() => {
    if (!produitScanne) return;
    setProduit({
      id: produitScanne,
      numero_serie: numeroSerieScanne || 'Produit sélectionné',
      modele: modeleScanne || '',
    });
    setRechercheSerie('');
    setProduitsTrouves([]);
    setErreurRechercheProduit('');
    setErreur('');
  }, [produitScanne, numeroSerieScanne, modeleScanne]);

  async function scannerProduit() {
    setErreur('');
    if (navigation) {
      navigation.navigate('ScannerQr', { mode: 'distribution' });
      return;
    }
    router.push({ pathname: '/products/scan', params: { mode: 'distribution' } } as never);
  }

  async function rechercherProduitParSerie() {
    const serie = rechercheSerie.trim();
    if (!serie) {
      setErreurRechercheProduit('Saisissez un numéro de série.');
      return;
    }

    setRechercheProduitEnCours(true);
    setErreurRechercheProduit('');
    setProduitsTrouves([]);
    try {
      const resultats = await produitsApi.rechercher(serie, 'numero_serie');
      setProduitsTrouves(resultats);
      if (resultats.length === 0) setErreurRechercheProduit('Aucun équipement trouvé pour ce numéro de série.');
    } catch (e: unknown) {
      setErreurRechercheProduit(
        e instanceof Error ? e.message : 'Recherche de l’équipement indisponible.',
      );
    } finally {
      setRechercheProduitEnCours(false);
    }
  }

  function selectionnerProduit(produitChoisi: Produit) {
    setProduit({
      id: produitChoisi.id,
      numero_serie: produitChoisi.numero_serie,
      modele: produitChoisi.modele,
      codeQr: produitChoisi.codeQr,
    });
    setRechercheSerie('');
    setProduitsTrouves([]);
    setErreurRechercheProduit('');
    setErreur('');
  }

  function selectionnerMenage(menage: MenageMobileOption) {
    const projetDuMenage = menage.projet_id
      ? projets.find((projet) => projet.id === menage.projet_id)
      : null;
    if (menage.projet_id && !projetDuMenage) {
      setErreur('Le projet associé à ce ménage n’est pas disponible pour votre compte.');
      return;
    }
    if (projetDuMenage) setProjetIdSelectionne(projetDuMenage.id);
    setMenageIdSelectionne(menage.id);
    setRechercheMenage('');
    setListeMenagesOuverte(false);
    setErreur('');
  }

  async function choisirPhoto() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setErreur('Autorisez l’accès aux photos pour joindre une preuve.');
      return;
    }
    const resultat = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      quality: 0.8,
    });
    if (resultat.canceled) return;
    const nouvellesPhotos = resultat.assets.map((asset) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      uri: asset.uri,
      type_mime: asset.mimeType || 'image/jpeg',
      date_capture: new Date().toISOString(),
      width: asset.width,
      height: asset.height,
    }));
    setPhotos((actuelles) => [...actuelles, ...nouvellesPhotos]);
  }

  function validerFormulaire(): string | null {
    if (!produit) return 'Sélectionnez un équipement par numéro de série ou scannez son QR code.';
    if (!projetIdSelectionne) return 'Sélectionnez le projet auquel rattacher la distribution.';
    if (!menageIdSelectionne) return 'Sélectionnez le ménage bénéficiaire dans la liste des ménages importés.';
    if (canal === 'subventionne') {
      const montant = Number(prix.replace(',', '.'));
      if (!prix.trim() || !Number.isFinite(montant) || montant <= 0) return 'Saisissez un prix convenu valide.';
      if (!paiementAcquitte) return 'Confirmez l’encaissement avant de soumettre la distribution.';
    }
    if (photos.length === 0) return 'Ajoutez au moins une photo justificative.';
    if (gpsEnCours || !coordonnees) return 'La position GPS est nécessaire pour enregistrer la distribution.';
    return null;
  }

  async function soumettre() {
    const erreurValidation = validerFormulaire();
    if (erreurValidation) {
      setErreur(erreurValidation);
      return;
    }
    if (!produit || !coordonnees) return;

    setSoumissionEnCours(true);
    setErreur('');
    const donnees: CreationDistribution = {
      produit_id: produit.id,
      projet_id: projetIdSelectionne,
      menage_id: menageIdSelectionne,
      canal,
      ...(canal === 'subventionne' ? { prix: Number(prix.replace(',', '.')) } : {}),
      statut_paiement: canal === 'subventionne' ? 'paye' : 'non_applicable',
      latitude: coordonnees.latitude,
      longitude: coordonnees.longitude,
      ...(coordonnees.precisionGps !== null && coordonnees.precisionGps !== undefined
        ? { precision_gps: coordonnees.precisionGps }
        : {}),
      date_capture_appareil: new Date().toISOString(),
      photos,
    };

    try {
      const resultat = await distributionsApi.creer(donnees);
      if (resultat.enAttenteSync) {
        Alert.alert(
          'Distribution enregistrée hors ligne',
          'Les données et photos sont conservées sur cet appareil. Elles seront envoyées automatiquement au retour du réseau.',
        );
      } else {
        Alert.alert(
          'Distribution enregistrée',
          `La distribution de ${produit.numero_serie} a été transmise. Le statut du produit et du QR code est maintenant « distribué ».`,
        );
      }
      setProduit(null);
      setMenageIdSelectionne('');
      setPrix('');
      setPaiementAcquitte(false);
      setPhotos([]);
      if (navigation?.goBack) navigation.goBack();
      else if (router.canGoBack?.()) router.back();
    } catch (e) {
      setErreur((e as Error).message || 'Impossible d’enregistrer la distribution.');
    } finally {
      setSoumissionEnCours(false);
    }
  }

  return (
    <>
      <SyncStatusBanner />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Nouvelle distribution</Text>
        <Text style={styles.intro}>Sélectionnez le projet, le ménage bénéficiaire importé et l’équipement à remettre.</Text>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Canal de distribution</Text>
          <View style={styles.segment}>
            {([
              ['gratuit', 'Distribution Gratuite'],
              ['subventionne', 'Distribution Subventionnée'],
            ] as const).map(([valeur, libelle]) => (
              <Pressable key={valeur} accessibilityRole="button" accessibilityState={{ selected: canal === valeur }}
                onPress={() => { setCanal(valeur); setErreur(''); }}
                style={[styles.segmentButton, canal === valeur && styles.segmentActive]}>
                <Text style={[styles.segmentText, canal === valeur && styles.segmentTextActive]}>{libelle}</Text>
              </Pressable>
            ))}
          </View>
          {canal === 'subventionne' && <View style={styles.financeBox}>
            <Text style={styles.label}>Prix convenu (MGA) *</Text>
            <TextInput value={prix} onChangeText={setPrix} placeholder="Ex. 25000" keyboardType="decimal-pad" style={styles.input} />
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Paiement acquitté *</Text>
              <Switch value={paiementAcquitte} onValueChange={setPaiementAcquitte} accessibilityLabel="Paiement acquitté" />
            </View>
            {!paiementAcquitte && <Text style={styles.helper}>Confirmez l’encaissement pour valider une distribution subventionnée.</Text>}
          </View>}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Projet &amp; Bailleur / Ministère</Text>
          {projets.length === 0 ? (
            <Text style={styles.helper}>Aucun projet disponible. Créez un projet avant d’enregistrer une distribution.</Text>
          ) : (
            <>
              <View style={{ gap: 6 }}>
                {projets.map((p) => {
                  const actif = p.id === projetIdSelectionne;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => {
                        setProjetIdSelectionne(p.id);
                        setMenageIdSelectionne('');
                        setRechercheMenage('');
                        setListeMenagesOuverte(false);
                      }}
                      style={[
                        styles.segmentButton,
                        { minHeight: 42, alignItems: 'flex-start', paddingHorizontal: 12 },
                        actif && styles.segmentActive,
                      ]}
                    >
                      <Text style={[styles.segmentText, actif && styles.segmentTextActive]}>
                        {p.titre} ({p.id.slice(0, 8)}…)
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {projetSelectionne && (
                <Text style={styles.helper}>
                  Bailleur / Ministère rattaché : {bailleurAssocie}
                </Text>
              )}
            </>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Équipement (scan QR optionnel)</Text>
          {produit && <View style={styles.productCard}>
            <Text style={styles.productSerial}>{produit.numero_serie}</Text>
            {!!produit.modele && <Text style={styles.helper}>{produit.modele}</Text>}
            {!!produit.codeQr?.code && <Text style={styles.helper}>QR : {produit.codeQr.code}</Text>}
          </View>}
          <Pressable accessibilityRole="button" onPress={() => void scannerProduit()} style={styles.scanButton}>
            <Text style={styles.scanText}>
              {produit ? 'Scanner un autre équipement (optionnel)' : 'Scanner un QR code (optionnel)'}
            </Text>
          </Pressable>
          <Text style={styles.label}>Ou rechercher l’équipement par numéro de série</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              value={rechercheSerie}
              onChangeText={(valeur) => {
                setRechercheSerie(valeur);
                setErreurRechercheProduit('');
                setProduitsTrouves([]);
              }}
              onSubmitEditing={() => void rechercherProduitParSerie()}
              placeholder="Ex. PM07"
              autoCapitalize="characters"
              returnKeyType="search"
              style={[styles.input, { flex: 1 }]}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => void rechercherProduitParSerie()}
              disabled={rechercheProduitEnCours}
              style={[styles.secondaryButton, { paddingHorizontal: 12 }, rechercheProduitEnCours && styles.disabled]}
            >
              {rechercheProduitEnCours
                ? <ActivityIndicator />
                : <Text style={styles.secondaryButtonText}>Rechercher</Text>}
            </Pressable>
          </View>
          {!!erreurRechercheProduit && <Text style={styles.errorText}>{erreurRechercheProduit}</Text>}
          {produitsTrouves.length > 0 && (
            <View style={{ gap: 6 }}>
              {produitsTrouves.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => selectionnerProduit(item)}
                  style={styles.segmentButton}
                >
                  <Text style={styles.segmentText}>{item.numero_serie}</Text>
                  {!!item.modele && <Text style={styles.helper}>{item.modele}</Text>}
                </Pressable>
              ))}
            </View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Bénéficiaires (ménage importé)</Text>
          <Text style={styles.helper}>
            Recherchez puis sélectionnez un ménage enregistré. Ses informations seront reprises automatiquement dans la distribution.
          </Text>
          {menagesEnCours ? (
            <ActivityIndicator />
          ) : !!erreurMenages ? (
            <Text style={styles.errorText}>{erreurMenages}</Text>
          ) : menages.length === 0 ? (
            <Text style={styles.helper}>
              Aucun ménage n’est enregistré dans la base de données.
            </Text>
          ) : (
            <>
              <TextInput
                value={rechercheMenage}
                onChangeText={(valeur) => {
                  setRechercheMenage(valeur);
                  setListeMenagesOuverte(true);
                }}
                onFocus={() => setListeMenagesOuverte(true)}
                placeholder={`Rechercher parmi ${menages.length} ménages (nom, CIN, téléphone, fokontany)`}
                autoCapitalize="none"
                style={styles.input}
              />
              {menageSelectionne && (
                <View style={styles.productCard}>
                  <Text style={styles.productSerial}>{menageSelectionne.nom_complet}</Text>
                  <Text style={styles.helper}>CIN : {menageSelectionne.cin || 'Non renseignée'}</Text>
                  <Text style={styles.helper}>Téléphone : {menageSelectionne.telephone || 'Non renseigné'}</Text>
                  <Text style={styles.helper}>
                    Localisation : {[menageSelectionne.localite, menageSelectionne.commune, menageSelectionne.district, menageSelectionne.region]
                      .filter(Boolean)
                      .join(' · ') || 'Non renseignée'}
                  </Text>
                  <Text style={styles.helper}>Adresse : {menageSelectionne.adresse || 'Non renseignée'}</Text>
                  <Text style={styles.helper}>
                    Taille du ménage : {menageSelectionne.nombre_personnes ?? 'Non renseignée'}
                    {menageSelectionne.nombre_adultes !== null && ` · Adultes : ${menageSelectionne.nombre_adultes}`}
                    {menageSelectionne.nombre_enfants !== null && ` · Enfants : ${menageSelectionne.nombre_enfants}`}
                  </Text>
                </View>
              )}
              {listeMenagesOuverte && (
                <ScrollView
                  nestedScrollEnabled
                  keyboardShouldPersistTaps="handled"
                  style={{ maxHeight: 280 }}
                >
                  {menagesFiltres.length === 0 ? (
                    <Text style={styles.helper}>Aucun ménage ne correspond à cette recherche.</Text>
                  ) : (
                    menagesFiltres.map((menage) => {
                      const actif = menage.id === menageIdSelectionne;
                      return (
                        <Pressable
                          key={menage.id}
                          onPress={() => selectionnerMenage(menage)}
                          style={[
                            styles.segmentButton,
                            { minHeight: 52, alignItems: 'flex-start', paddingHorizontal: 12, paddingVertical: 8 },
                            actif && styles.segmentActive,
                          ]}
                        >
                          <Text style={[styles.segmentText, { textAlign: 'left' }, actif && styles.segmentTextActive]}>
                            {menage.nom_complet}
                          </Text>
                          <Text style={[styles.helper, actif && { color: '#dbeafe' }]}>
                            {[menage.cin ? `CIN ${menage.cin}` : null, menage.numero_serie ? `N° ${menage.numero_serie}` : null]
                              .filter(Boolean)
                              .join(' · ') || 'Références non renseignées'}
                          </Text>
                          <Text style={[styles.helper, actif && { color: '#dbeafe' }]}>
                            {[menage.localite, menage.commune, menage.district, menage.region]
                              .filter(Boolean)
                              .join(' · ') || 'Localisation non renseignée'}
                          </Text>
                        </Pressable>
                      );
                    })
                  )}
                </ScrollView>
              )}
            </>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Preuves photographiques</Text>
          <Text style={styles.helper}>Photographiez le bénéficiaire avec le foyer amélioré et la fiche d’émargement signée.</Text>
          <View style={styles.photoActions}>
            <Pressable onPress={() => setCameraVisible(true)} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Prendre une photo</Text></Pressable>
            <Pressable onPress={() => void choisirPhoto()} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Choisir des photos</Text></Pressable>
          </View>
          {photos.length === 0 ? <Text style={styles.helper}>Ajoutez au moins une photo justificative.</Text> :
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoList}>
              {photos.map((photo) => <Pressable key={photo.id} onPress={() => setPhotos((liste) => liste.filter((item) => item.id !== photo.id))}>
                <Image source={{ uri: photo.uri }} style={{ width: 76, height: 76, borderRadius: 9 }} />
                <Text style={styles.removePhoto}>Retirer</Text>
              </Pressable>)}
            </ScrollView>}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Position GPS</Text>
          <Text style={styles.label}>Latitude</Text>
          <Text accessibilityLabel="Latitude GPS" style={styles.gpsValue}>{gpsEnCours ? 'Acquisition…' : coordonnees?.latitude.toFixed(6) || 'Indisponible'}</Text>
          <Text style={styles.label}>Longitude</Text>
          <Text accessibilityLabel="Longitude GPS" style={styles.gpsValue}>{gpsEnCours ? 'Acquisition…' : coordonnees?.longitude.toFixed(6) || 'Indisponible'}</Text>
          {coordonnees?.precisionGps !== null && coordonnees?.precisionGps !== undefined &&
            <Text style={styles.helper}>Précision estimée : ± {Math.round(coordonnees.precisionGps)} m</Text>}
          {!!erreurGps && <Text style={styles.errorText}>{erreurGps}</Text>}
        </View>

        {!!erreur && <Text accessibilityRole="alert" style={styles.errorBox}>{erreur}</Text>}
        <Pressable accessibilityRole="button" onPress={() => void soumettre()} disabled={soumissionEnCours} style={[styles.submitButton, soumissionEnCours && styles.disabled]}>
          {soumissionEnCours ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>Enregistrer la distribution</Text>}
        </Pressable>
      </ScrollView>
      <CameraPreuveModal visible={cameraVisible} photos={photos} onChangePhotos={setPhotos} onClose={() => setCameraVisible(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, paddingBottom: 40, gap: 14, backgroundColor: '#f8fafc' },
  title: { fontSize: 25, fontWeight: '800', color: '#0f172a' },
  intro: { color: '#475569', lineHeight: 21, marginBottom: 4 },
  section: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 14, padding: 15, gap: 9 },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: '#0f172a', marginBottom: 3 },
  segment: { flexDirection: 'row', gap: 8 },
  segmentButton: { flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, backgroundColor: '#fff' },
  segmentActive: { backgroundColor: '#1d4ed8', borderColor: '#1d4ed8' },
  segmentText: { textAlign: 'center', fontWeight: '700', color: '#334155', fontSize: 13 }, segmentTextActive: { color: '#fff' },
  financeBox: { marginTop: 8, padding: 12, borderRadius: 10, backgroundColor: '#eff6ff', gap: 8 },
  label: { color: '#475569', fontSize: 13, fontWeight: '600', marginTop: 3 },
  input: { minHeight: 46, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 9, paddingHorizontal: 12, color: '#0f172a', backgroundColor: '#fff' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 3 }, switchLabel: { color: '#1e293b', fontWeight: '700' },
  helper: { color: '#64748b', fontSize: 12, lineHeight: 18 },
  productCard: { borderRadius: 10, backgroundColor: '#eff6ff', padding: 13, gap: 4 }, productSerial: { fontSize: 17, color: '#1e3a8a', fontWeight: '800' },
  link: { color: '#1d4ed8', fontSize: 14, fontWeight: '700', paddingVertical: 4 },
  scanButton: { minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#1d4ed8' }, scanText: { color: '#fff', fontWeight: '700' },
  photoActions: { flexDirection: 'row', gap: 8 }, secondaryButton: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: '#2563eb', borderRadius: 9, alignItems: 'center', justifyContent: 'center' }, secondaryButtonText: { color: '#1d4ed8', fontWeight: '700', fontSize: 13 },
  photoList: { gap: 10, paddingTop: 5 }, removePhoto: { textAlign: 'center', color: '#b91c1c', fontSize: 12, paddingTop: 3 },
  gpsValue: { color: '#0f172a', fontVariant: ['tabular-nums'] }, errorText: { color: '#b91c1c', fontSize: 13 }, errorBox: { color: '#991b1b', backgroundColor: '#fef2f2', borderColor: '#fecaca', borderWidth: 1, padding: 12, borderRadius: 9 },
  submitButton: { minHeight: 52, backgroundColor: '#15803d', borderRadius: 11, justifyContent: 'center', alignItems: 'center', marginTop: 3 }, submitText: { color: '#fff', fontWeight: '800', fontSize: 16 }, disabled: { opacity: 0.6 },
});