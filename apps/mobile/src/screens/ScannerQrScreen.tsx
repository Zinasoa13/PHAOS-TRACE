import { useState } from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { produitsApi } from '../services/produits.api';

export default function ScannerQrScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [message, setMessage] = useState('Cadrez le QR code du produit.');
  const [rechercheEnCours, setRechercheEnCours] = useState(false);
  const router = useRouter();

  async function decoder(code: string) {
    if (rechercheEnCours || !code) return;
    setRechercheEnCours(true);
    setMessage('Recherche du produit…');
    try {
      const produits = await produitsApi.rechercher(code.trim());
      if (!produits[0]) throw new Error('Produit non trouvé');
      router.push(`/products/${produits[0].id}`);
    } catch (e) {
      setMessage((e as Error).message === 'Produit non trouvé' ? 'Produit non trouvé' : 'Impossible de vérifier ce code.');
      setRechercheEnCours(false);
    }
  }

  if (!permission) return <View style={styles.center}><Text>Chargement des autorisations caméra…</Text></View>;
  if (!permission.granted) return <View style={styles.center}><Text style={styles.message}>L’accès à la caméra est nécessaire pour scanner un produit.</Text><Button title="Autoriser la caméra" onPress={() => void requestPermission()} /></View>;

  return <View style={styles.container}>
    <Text style={styles.title}>Scanner un produit</Text>
    <CameraView style={styles.camera} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
      onBarcodeScanned={rechercheEnCours ? undefined : ({ data }) => void decoder(data)} />
    <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text>
  </View>;
}

const styles = StyleSheet.create({ container: { flex:  1, padding: 20, gap: 16, backgroundColor: '#fff' }, center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 16 }, camera: { flex: 1, minHeight: 320, borderRadius: 16, overflow: 'hidden' }, title: { fontSize: 24, fontWeight: '700' }, message: { fontSize: 16, textAlign: 'center' } });
