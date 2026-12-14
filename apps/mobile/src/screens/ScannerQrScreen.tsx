import { useRef, useState } from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { distributionsApi } from '../services/distributions.api';

/**
 * Écran de scan QR réservé aux AGENTS TERRAINS qui enregistrent les mouvements
 * des produits (distribution, réception).
 * Les agents terrains ne sont pas soumis au verrouillage d'abonnement client.
 */

interface ScannerQrScreenProps {
  route?: { params?: { mode?: string } };
  navigation?: {
    navigate: (
      route: 'Distribution',
      params: { productId: string; numeroSerie: string; modele: string },
    ) => void;
  };
}

export default function ScannerQrScreen({
  route,
  navigation,
}: ScannerQrScreenProps = {}) {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const modeDistribution =
    mode === 'distribution' || route?.params?.mode === 'distribution';
  const [permission, requestPermission] = useCameraPermissions();
  const [message, setMessage] = useState(
    'Agent terrain : cadrez le QR code du produit pour enregistrer le mouvement.',
  );
  const [rechercheEnCours, setRechercheEnCours] = useState(false);
  const router = useRouter();
  // Dernier code en échec : ignoré quelques secondes pour éviter que la caméra
  // relise le même QR en boucle (« Vérification… » / « Produit non trouvé »).
  const dernierEchec = useRef<{ code: string; jusqua: number } | null>(null);

  async function decoder(code: string) {
    if (rechercheEnCours || !code) return;
    const echec = dernierEchec.current;
    if (echec && echec.code === code && Date.now() < echec.jusqua) return;
    setRechercheEnCours(true);
    setMessage('Vérification du produit en cours…');

    try {
      // « Disponible uniquement » ne concerne que la distribution : pour les
      // autres mouvements, un foyer vendu ou distribué doit être reconnu.
      const produit = await distributionsApi.resoudreProduit(
        code.trim(),
        modeDistribution,
      );
      dernierEchec.current = null;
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
        } as never);
      } else {
        router.push({
          pathname: '/products/[id]',
          params: { id: produit.id },
        });
      }
    } catch (e: unknown) {
      const messageErreur =
        e instanceof Error && e.message.trim().length > 0
          ? e.message
          : 'Impossible de vérifier ce code.';
      setMessage(
        messageErreur === 'Produit non trouvé' && modeDistribution
          ? 'Ce foyer n’est pas disponible pour une distribution (ou introuvable). Éloignez la caméra pour scanner un autre QR.'
          : messageErreur || 'Impossible de vérifier ce code.',
      );
      dernierEchec.current = { code, jusqua: Date.now() + 4000 };
      setRechercheEnCours(false);
    }
  }

  if (!permission) {
    return (
      <View style={styles.center}>
        <Text>Chargement des autorisations caméra…</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>
          L’accès à la caméra est nécessaire pour scanner un produit sur le terrain.
        </Text>
        <Button
          title="Autoriser la caméra"
          onPress={() => void requestPermission()}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerBadge}>
        <Text style={styles.headerBadgeText}>AGENT TERRAIN • MOUVEMENTS PRODUITS</Text>
      </View>
      <Text style={styles.title}>
        {modeDistribution
          ? 'Scanner l’équipement à distribuer'
          : 'Scanner un produit (mouvement)'}
      </Text>
      <CameraView
        style={styles.camera}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={
          rechercheEnCours ? undefined : ({ data }) => void decoder(data)
        }
      />
      <Text accessibilityLiveRegion="polite" style={styles.message}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: 14, backgroundColor: '#fff' },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 16,
  },
  headerBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  headerBadgeText: {
    color: '#0369A1',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  camera: { flex: 1, minHeight: 320, borderRadius: 16, overflow: 'hidden' },
  title: { fontSize: 22, fontWeight: '700', color: '#0F172A' },
  message: { fontSize: 15, textAlign: 'center', color: '#334155' },
});