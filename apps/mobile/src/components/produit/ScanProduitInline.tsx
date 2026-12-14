import React, { useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { produitsApi } from '../../services/produits.api';
import { extraireNumeroSerieDuQr } from '../../services/qr-payload';

/**
 * Déduit le numéro de série d'un QR scanné :
 * - QR signé (URL `…/{numero_serie}?s=…`) → dernier segment de l'URL ;
 * - code interne `QR-…` → recherche du produit portant ce code ;
 * - sinon, la valeur lue est déjà un numéro de série.
 */
export async function resoudreNumeroSerieScanne(donnees: string): Promise<string> {
  const valeur = donnees.trim();
  const depuisUrl = extraireNumeroSerieDuQr(valeur);
  if (depuisUrl) return depuisUrl;
  if (/^QR-/i.test(valeur)) {
    try {
      const produits = await produitsApi.rechercher(valeur);
      const produit = produits.find((p) => p.codeQr?.code === valeur);
      if (produit) return produit.numero_serie;
    } catch {
      // On conserve la valeur brute : la fiche produit signalera l'erreur.
    }
  }
  return valeur;
}

interface ScanProduitInlineProps {
  /** Appelé une seule fois par scan, avec le numéro de série reconnu. */
  onNumeroSerie: (numeroSerie: string) => void;
  libelle?: string;
}

/**
 * Scanner QR intégré au formulaire : la caméra s'ouvre sur place (la page ne
 * change pas) et se ferme dès qu'un code est lu, ce qui évite les lectures en
 * boucle du même QR.
 */
export function ScanProduitInline({
  onNumeroSerie,
  libelle = 'Scanner le QR code',
}: ScanProduitInlineProps) {
  const [permission, demanderPermission] = useCameraPermissions();
  const [ouvert, setOuvert] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const verrou = useRef(false);

  async function ouvrir() {
    setMessage(null);
    if (!permission?.granted) {
      const reponse = await demanderPermission();
      if (!reponse.granted) {
        setMessage('L’accès à la caméra est nécessaire pour scanner le QR code.');
        return;
      }
    }
    verrou.current = false;
    setOuvert(true);
  }

  function lire(donnees: string) {
    if (verrou.current || !donnees.trim()) return;
    verrou.current = true;
    setOuvert(false);
    setMessage('Lecture du QR code…');
    void resoudreNumeroSerieScanne(donnees).then((numero) => {
      setMessage(null);
      onNumeroSerie(numero);
    });
  }

  return (
    <View style={styles.conteneur}>
      {ouvert ? (
        <>
          <View style={styles.cadreCamera}>
            <CameraView
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => lire(data)}
            />
          </View>
          <Text style={styles.aide}>Cadrez le QR code collé sur le foyer.</Text>
          <TouchableOpacity style={styles.boutonSecondaire} onPress={() => setOuvert(false)}>
            <Text style={styles.boutonSecondaireTexte}>Fermer le scanner</Text>
          </TouchableOpacity>
        </>
      ) : (
        <TouchableOpacity style={styles.bouton} onPress={() => void ouvrir()}>
          <Text style={styles.boutonTexte}>{libelle}</Text>
        </TouchableOpacity>
      )}
      {message ? <Text style={styles.aide}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  conteneur: { gap: 8 },
  cadreCamera: { height: 260, borderRadius: 12, overflow: 'hidden' },
  camera: { flex: 1 },
  aide: { fontSize: 12, color: '#475569', textAlign: 'center' },
  bouton: {
    backgroundColor: '#0F172A',
    borderRadius: 8,
    paddingVertical: 11,
    alignItems: 'center',
  },
  boutonTexte: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  boutonSecondaire: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: 'center',
  },
  boutonSecondaireTexte: { color: '#0F172A', fontSize: 13, fontWeight: '600' },
});
