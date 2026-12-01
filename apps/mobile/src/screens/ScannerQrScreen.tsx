import { useState } from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { distributionsApi } from '../services/distributions.api';
import { useAuthStore } from '../store/auth.store';
import {
  SubscriptionBlockedBanner,
  SubscriptionBlockedGuard,
} from '../components/SubscriptionBlockedBanner';

interface ScannerQrScreenProps {
  route?: { params?: { mode?: string } };
  navigation?: {
    navigate: (route: 'Distribution', params: { productId: string; numeroSerie: string; modele: string }) => void;
  };
}

export default function ScannerQrScreen({ route, navigation }: ScannerQrScreenProps = {}) {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const modeDistribution = mode === 'distribution' || route?.params?.mode === 'distribution';
  const [permission, requestPermission] = useCameraPermissions();
  const [message, setMessage] = useState('Cadrez le QR code du produit.');
  const [rechercheEnCours, setRechercheEnCours] = useState(false);
  const router = useRouter();
  const subscriptionBlocked = useAuthStore((s) => s.subscriptionBlocked);
  const subscriptionBlockedMessage = useAuthStore((s) => s.subscriptionBlockedMessage);
  const clearSubscriptionBlocked = useAuthStore((s) => s.clearSubscriptionBlocked);

  async function decoder(code: string) {
    if (subscriptionBlocked || rechercheEnCours || !code) return;
    setRechercheEnCours(true);
    setMessage('Recherche du produit…');
    try {
      const produit = await distributionsApi.resoudreProduit(code.trim());
      if (modeDistribution && navigation) {
        navigation.navigate('Distribution', {
          productId: produit.id,
          numeroSerie: produit.numero_serie,
          modele: produit.modele,
        });
      } else if (modeDistribution) {
        router.replace({
          pathname: '/distributions/new',
          params: {
            productId: produit.id,
            numeroSerie: produit.numero_serie,
            modele: produit.modele,
          },
        });
      } else {
        router.push(`/products/${produit.id}`);
      }
    } catch (e) {
      const messageErreur = (e as Error).message;
      setMessage(messageErreur === 'Produit non trouvé' ? messageErreur : messageErreur || 'Impossible de vérifier ce code.');
      setRechercheEnCours(false);
    }
  }

  if (subscriptionBlocked) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>{modeDistribution ? 'Choisir l’équipement à distribuer' : 'Scanner un produit'}</Text>
        <SubscriptionBlockedBanner
          blocked={subscriptionBlocked}
          message={subscriptionBlockedMessage ?? undefined}
          onRetry={clearSubscriptionBlocked}
        />
      </View>
    );
  }

  if (!permission) return <View style={styles.center}><Text>Chargement des autorisations caméra…</Text></View>;
  if (!permission.granted) return <View style={styles.center}>
    <Text style={styles.message}>L’accès à la caméra est nécessaire pour scanner un produit.</Text>
    <Button title="Autoriser la caméra" onPress={() => void requestPermission()} />
  </View>;

  return <View style={styles.container}>
    <Text style={styles.title}>{modeDistribution ? 'Choisir l’équipement à distribuer' : 'Scanner un produit'}</Text>
    <SubscriptionBlockedGuard
      blocked={subscriptionBlocked}
      message={subscriptionBlockedMessage ?? undefined}
      onRetry={clearSubscriptionBlocked}
    >
      <CameraView style={styles.camera} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={subscriptionBlocked || rechercheEnCours ? undefined : ({ data }) => void decoder(data)} />
      <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text>
    </SubscriptionBlockedGuard>
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: 16, backgroundColor: '#fff' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 16 },
  camera: { flex: 1, minHeight: 320, borderRadius: 16, overflow: 'hidden' },
  title: { fontSize: 24, fontWeight: '700' },
  message: { fontSize: 16, textAlign: 'center' },
});
