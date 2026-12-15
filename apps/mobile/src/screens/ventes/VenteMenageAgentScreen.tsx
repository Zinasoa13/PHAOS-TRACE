import React, { useCallback, useEffect, useState } from 'react';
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
import * as ImagePicker from 'expo-image-picker';
import {
  CameraPreuveModal,
  type PhotoPreuveItem,
} from '../../components/CameraPreuveModal';
import { useGeolocation } from '../../hooks/useGeolocation';
import {
  ventesApi,
  type MenageNonValideItem,
  type MoyenPaiementVente,
  type FichierFactureMobile,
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

export const VenteMenageAgentScreen: React.FC = () => {
  const {
    coordonnees,
    enChargement: gpsLoading,
    erreur: gpsError,
    rafraichirPosition,
  } = useGeolocation();

  const [menages, setMenages] = useState<MenageNonValideItem[]>([]);
  const [loadingMenages, setLoadingMenages] = useState(true);
  const [selectedMenageId, setSelectedMenageId] = useState<string | null>(null);
  const [regionSaisie, setRegionSaisie] = useState('');

  const [numerosSerieText, setNumerosSerieText] = useState('');
  const [prixUnitaire, setPrixUnitaire] = useState('');
  const [moyenPaiement] = useState<MoyenPaiementVente>('ESPECES');
  const [photos, setPhotos] = useState<PhotoPreuveItem[]>([]);
  const [cameraVisible, setCameraVisible] = useState(false);
  const [facturePaiement, setFacturePaiement] = useState<FichierFactureMobile | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);

  const chargerMenages = useCallback(async () => {
    setLoadingMenages(true);
    setErreur(null);
    try {
      const list = await ventesApi.listerMenagesNonValides();
      setMenages(list);
      if (list.length > 0 && !selectedMenageId) {
        setSelectedMenageId(list[0].id);
      }
    } catch (err: unknown) {
      setErreur(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les ménages non validés.',
      );
    } finally {
      setLoadingMenages(false);
    }
  }, [selectedMenageId]);

  useEffect(() => {
    void chargerMenages();
  }, [chargerMenages]);

  const handleSoumettre = async () => {
    setErreur(null);
    setSucces(null);

    if (!selectedMenageId) {
      setErreur('Veuillez sélectionner un ménage en attente de validation.');
      return;
    }
    const menageSelectionne = menages.find(
      (menage) => menage.id === selectedMenageId,
    );
    const region =
      regionSaisie.trim() ||
      menageSelectionne?.faritra?.trim() ||
      menageSelectionne?.region?.trim();
    if (!region) {
      setErreur('La région du ménage est requise pour enregistrer la vente.');
      return;
    }
    if (!coordonnees) {
      setErreur('La position GPS est requise.');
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
      const compressees = photos.length > 0 ? await compresserImages(photos) : [];
      await ventesApi.creerVenteMenageAgent({
        menage_id: selectedMenageId,
        region,
        numeros_serie: numerosSerie.length > 0 ? numerosSerie : undefined,
        prix_unitaire: prix,
        moyen_paiement: moyenPaiement,
        latitude: coordonnees.latitude,
        longitude: coordonnees.longitude,
        photos_urls: compressees.map((p) => p.uri),
        facture_paiement: facturePaiement || undefined,
      });

      setSucces('Vente ménage validée avec succès.');
      Alert.alert('Vente validée', 'Le ménage a été marqué comme validé.');
      setNumerosSerieText('');
      setPrixUnitaire('');
      setPhotos([]);
      setFacturePaiement(null);
      setSelectedMenageId(null);
      setRegionSaisie('');
      await chargerMenages();
    } catch (err: unknown) {
      setErreur(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la validation de la vente ménage.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const choisirFacture = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setErreur('Autorisez l’accès aux photos pour joindre la facture de paiement.');
      return;
    }
    const resultat = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (resultat.canceled || !resultat.assets[0]) return;
    const asset = resultat.assets[0];
    try {
      const compressee = (await compresserImages([{
        id: `facture-${Date.now()}`,
        uri: asset.uri,
        type_mime: asset.mimeType || 'image/jpeg',
        date_capture: new Date().toISOString(),
        width: asset.width,
        height: asset.height,
      }]))[0];
      setFacturePaiement({
        uri: compressee.uri,
        name: `facture_paiement_${Date.now()}.jpg`,
        type: 'image/jpeg',
      });
      setErreur(null);
    } catch (error) {
      setErreur(error instanceof Error ? error.message : 'Impossible de préparer la facture.');
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Vente à un ménage</Text>
      <Text style={styles.subtitle}>
        Sélectionnez un ménage au statut « Non validée » et finalisez la vente.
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
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>
            1. Ménages en attente ({menages.length})
          </Text>
          <TouchableOpacity onPress={() => void chargerMenages()}>
            <Text style={styles.link}>Actualiser</Text>
          </TouchableOpacity>
        </View>

        {loadingMenages ? (
          <SkeletonListe lignes={4} sousLignes={1} libelle="Chargement des ménages en attente" />
        ) : menages.length === 0 ? (
          <Text style={styles.muted}>
            Aucun ménage au statut « Non validée ».
          </Text>
        ) : (
          <View style={{ gap: 8 }}>
            {menages.map((m) => {
              const selected = m.id === selectedMenageId;
              const nom =
                m.nom_chef_menage ||
                m.anarana_sy_fanampiny_loham_pianakaviana ||
                m.nom ||
                'Ménage';
              const tel = m.telephone || m.laharana_telefaonina || '—';
              const lieu = m.fokontany || m.village || m.commune || '—';
              return (
                <TouchableOpacity
                  key={m.id}
                  onPress={() => setSelectedMenageId(m.id)}
                  style={[
                    styles.menageItem,
                    selected && styles.menageItemSelected,
                  ]}
                >
                  <Text style={styles.menageName}>{nom}</Text>
                  <Text style={styles.menageMeta}>
                    Tél : {tel} · {lieu}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Facture de paiement (facultative)</Text>
        <Text style={styles.muted}>
          Vous pouvez soumettre la vente sans ce document. Son absence créera une anomalie « Manque de preuves — Facture de paiement ».
        </Text>
        {facturePaiement ? (
          <View style={styles.rowBetween}>
            <Text style={styles.menageMeta}>{facturePaiement.name}</Text>
            <TouchableOpacity onPress={() => setFacturePaiement(null)}>
              <Text style={styles.link}>Retirer</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity onPress={() => void choisirFacture()}>
            <Text style={styles.link}>Ajouter la facture de paiement</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Région du ménage *</Text>
        <TextInput
          style={styles.input}
          value={regionSaisie}
          onChangeText={setRegionSaisie}
          placeholder={
            menages.find((menage) => menage.id === selectedMenageId)?.faritra ||
            menages.find((menage) => menage.id === selectedMenageId)?.region ||
            'ex: Analamanga'
          }
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>2. Produits & Prix</Text>
        <Text style={styles.label}>Numéro(s) de série du foyer</Text>
        <ScanProduitInline
          libelle="Scanner le QR code d’un foyer"
          onNumeroSerie={(numero) =>
            setNumerosSerieText((texte) => ajouterNumeroSerie(texte, numero))
          }
        />
        <TextInput
          style={styles.input}
          value={numerosSerieText}
          onChangeText={setNumerosSerieText}
          placeholder="ex: PT-002-000077"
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
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>
            3. Preuves photo ({photos.length})
          </Text>
          <TouchableOpacity onPress={() => setCameraVisible(true)}>
            <Text style={styles.link}>Ajouter une photo</Text>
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
          <Text style={styles.muted}>Optionnel ou preuve de remise.</Text>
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
          <Text style={styles.submitBtnText}>Valider la vente ménage</Text>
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

export default VenteMenageAgentScreen;

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, backgroundColor: '#F8FAFC', paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontSize: 13, color: '#475569' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#E2E8F0', gap: 8 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  label: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 4 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 14, backgroundColor: '#FFFFFF' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: '#EA580C', fontSize: 13, fontWeight: '600' },
  muted: { fontSize: 13, color: '#64748B', fontStyle: 'italic' },
  menageItem: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 10, gap: 3 },
  menageItemSelected: { borderColor: '#EA580C', backgroundColor: '#FFF7ED' },
  menageName: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  menageMeta: { fontSize: 12, color: '#475569' },
  thumbnail: { width: 72, height: 72, borderRadius: 8 },
  gpsText: { fontSize: 13, fontWeight: '600', color: '#166534' },
  errorBox: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5', borderWidth: 1, borderRadius: 10, padding: 12 },
  errorText: { color: '#991B1B', fontSize: 13 },
  successBox: { backgroundColor: '#ECFDF5', borderColor: '#6EE7B7', borderWidth: 1, borderRadius: 10, padding: 12 },
  successText: { color: '#065F46', fontSize: 13, fontWeight: '600' },
  submitBtn: { backgroundColor: '#EA580C', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  submitBtnDisabled: { opacity: 0.45 },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
