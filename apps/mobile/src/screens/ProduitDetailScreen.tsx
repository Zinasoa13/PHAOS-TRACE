import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useRoute } from '@react-navigation/native';
import { produitsApi, type Produit } from '../services/produits.api';

export default function ProduitDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const route = useRoute<any>();
  const produitId = id || route.params?.id || route.params?.produitId || '';
  const [produit, setProduit] = useState<Produit | null>(null);
  const [erreur, setErreur] = useState('');
  useEffect(() => {
    let actif = true;
    produitsApi.obtenir(produitId).then((p) => { if (actif) setProduit(p); })
      .catch((e: Error) => { if (actif) setErreur(e.message); });
    return () => { actif = false; };
  }, [produitId]);
  if (erreur) return <View style={styles.center}><Text accessibilityRole="alert">{erreur}</Text></View>;
  if (!produit) return <View style={styles.center}><ActivityIndicator /><Text>Chargement de la fiche produit…</Text></View>;
  const lignes: [string, string | number | undefined][] = [
    ['Numéro de série', produit.numero_serie], ['Modèle', produit.modele], ['Catégorie', produit.categorie],
    ['Combustible', produit.combustible], ['Matériau', produit.materiau], ['Dimensions', produit.dimensions],
    ['Prix indicatif', produit.prix_indicatif], ['Masse', produit.masse], ['Rendement', produit.rendement],
    ['Économie de combustible', produit.economie_combustible], ['Conformité', produit.statut_conformite],
    ['Stock', produit.statut_stock], ['Code QR', produit.codeQr?.code],
  ];
  return <ScrollView contentContainerStyle={styles.container}><Text style={styles.title}>Fiche produit</Text>
    {lignes.filter(([, v]) => v !== undefined && v !== null).map(([label, value]) => <View key={label} style={styles.row}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text></View>)}
  </ScrollView>;
}
const styles = StyleSheet.create({ container: { padding: 20, gap: 10 }, center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 12 }, title: { fontSize: 24, fontWeight: '700', marginBottom: 12 }, row: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, padding: 14 }, label: { color: '#64748b', fontSize: 13 }, value: { fontSize: 16, fontWeight: '600', marginTop: 4 } });
