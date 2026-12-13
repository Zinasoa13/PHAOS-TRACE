import { useState } from 'react';
import {
  Alert,
  Button,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { activerQrPhysique } from '../services/qr-codes.api';
import { extraireNumeroSerieDuQr } from '../services/qr-payload';
import { BoutonDeconnexion } from '../components/BoutonDeconnexion';
import { useAuthStore } from '../store/auth.store';

export default function ActivationQrCodeScreen() {
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [scanOuvert, setScanOuvert] = useState(false);
  const [qrCode, setQrCode] = useState('');
  const [produitId, setProduitId] = useState('');
  const [numeroSerie, setNumeroSerie] = useState('');
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [enCours, setEnCours] = useState(false);

  async function prendrePhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission requise', 'Autorisez la caméra pour prendre la preuve photographique.');
      return;
    }
    const resultat = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (!resultat.canceled) setPhoto(resultat.assets[0]);
  }

  async function soumettre() {
    if ((!qrCode.trim() && !produitId.trim()) || !numeroSerie.trim() || !photo) {
      Alert.alert(
        'Informations obligatoires',
        'Renseignez le QR ou le produit, le numéro de série et prenez une photo.',
      );
      return;
    }

    setEnCours(true);
    try {
      await activerQrPhysique({
        qrCode: qrCode.trim() || undefined,
        produitId: produitId.trim() || undefined,
        numeroSerie: numeroSerie.trim(),
        photoUri: photo.uri,
        photoName: photo.fileName || 'activation-qr.jpg',
        photoType: photo.mimeType || 'image/jpeg',
      });
      Alert.alert('Activation réussie', 'Le QR est actif et le produit est en stock.');
      setQrCode('');
      setProduitId('');
      setNumeroSerie('');
      setPhoto(null);
    } catch (error) {
      // Un 401 a déjà vidé la session : la garde globale redirige vers
      // l'écran de connexion, inutile d'afficher une alerte par-dessus.
      if (!useAuthStore.getState().isAuthenticated) return;
      Alert.alert(
        'Échec de l’activation',
        error instanceof Error ? error.message : 'Erreur inconnue.',
      );
    } finally {
      setEnCours(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.entete}>
        <Text style={styles.title}>Activation QR code</Text>
        <BoutonDeconnexion compact />
      </View>
      <Text style={styles.subtitle}>
        Cadrez le QR collé sur le produit, vérifiez le numéro de série puis ajoutez une photo.
      </Text>

      {scanOuvert ? (
        <View style={styles.scanContainer}>
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => {
              const code = data.trim();
              setQrCode(code);
              const numero = extraireNumeroSerieDuQr(code);
              if (numero) setNumeroSerie(numero);
              setScanOuvert(false);
            }}
          />
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => setScanOuvert(false)}
          >
            <Text style={styles.secondaryButtonText}>Fermer le scanner</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <Button
          title="Scanner le QR code"
          onPress={async () => {
            if (!cameraPermission?.granted) {
              await requestCameraPermission();
            } else {
              setScanOuvert(true);
            }
          }}
        />
      )}

      <TextInput
        style={styles.input}
        value={qrCode}
        onChangeText={setQrCode}
        placeholder="Code QR"
      />
      <TextInput
        style={styles.input}
        value={produitId}
        onChangeText={setProduitId}
        placeholder="Identifiant produit (facultatif)"
      />
      <TextInput
        style={styles.input}
        value={numeroSerie}
        onChangeText={setNumeroSerie}
        placeholder="Numéro de série"
        autoCapitalize="characters"
      />

      <TouchableOpacity style={styles.secondaryButton} onPress={prendrePhoto}>
        <Text style={styles.secondaryButtonText}>
          {photo ? 'Changer la photo' : 'Prendre la photo du produit'}
        </Text>
      </TouchableOpacity>
      {photo && (
        <Image source={{ uri: photo.uri }} style={styles.preview} resizeMode="cover" />
      )}

      <TouchableOpacity
        style={[styles.primaryButton, enCours && styles.disabledButton]}
        disabled={enCours}
        onPress={() => void soumettre()}
      >
        <Text style={styles.primaryButtonText}>
          {enCours ? 'Activation en cours...' : 'Activer le QR code'}
        </Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, backgroundColor: '#fff', flexGrow: 1 },
  entete: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: { fontSize: 24, fontWeight: '800', color: '#0f172a' },
  subtitle: { color: '#475569', lineHeight: 20 },
  scanContainer: { height: 280, gap: 8 },
  camera: { flex: 1, borderRadius: 12, overflow: 'hidden' },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  preview: { width: '100%', height: 220, borderRadius: 12 },
  secondaryButton: {
    borderWidth: 1,
    borderColor: '#2563eb',
    borderRadius: 10,
    alignItems: 'center',
    paddingVertical: 10,
  },
  secondaryButtonText: { color: '#1d4ed8', fontWeight: '700' },
  primaryButton: {
    backgroundColor: '#1d4ed8',
    borderRadius: 10,
    alignItems: 'center',
    paddingVertical: 13,
  },
  disabledButton: { opacity: 0.6 },
  primaryButtonText: { color: '#fff', fontWeight: '800' },
});
