import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useRoute } from '@react-navigation/native';
import { produitsApi, type ProduitDetails, type ProductHistoryEvent } from '../services/produits.api';
import ProductHistoryTimeline from '../components/ProductHistoryTimeline';

export default function ProduitDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const route = useRoute<any>();
  const produitId = id || route.params?.id || route.params?.produitId || '';
  const [produit, setProduit] = useState<ProduitDetails | null>(null);
  const [erreur, setErreur] = useState('');
  const [historique, setHistorique] = useState<ProductHistoryEvent[]>([]);
  const [historiqueEnCours, setHistoriqueEnCours] = useState(true);
  const [erreurHistorique, setErreurHistorique] = useState('');
  useEffect(() => {
    let actif = true;
    setHistoriqueEnCours(true);
    setErreurHistorique('');
    produitsApi.obtenir(produitId).then((p) => { if (actif) setProduit(p); })
      .catch((e: Error) => { if (actif) setErreur(e.message); });
    produitsApi.obtenirHistorique(produitId)
      .then((events) => { if (actif) setHistorique(events); })
      .catch((e: Error) => { if (actif) setErreurHistorique(e.message); })
      .finally(() => { if (actif) setHistoriqueEnCours(false); });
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
    ['Statut du QR', produit.codeQr?.statut], ['Référence lot', produit.reference_lot],
    ['Lot produit', produit.lotProduit?.code_lot], ['Fichier d’import', produit.lotImport?.nom_fichier],
    ['Statut de l’import', produit.lotImport?.statut],
  ];
  return <ScrollView contentContainerStyle={styles.container}><Text style={styles.title}>Fiche produit</Text>
    {produit.dolibarr_indisponible && <View accessibilityRole="alert" style={styles.notice}><Text style={styles.noticeText}>{produit.message_information || 'Données commerciales Dolibarr indisponibles. Les données locales PHAOS sont affichées.'}</Text></View>}
    <Text style={styles.sectionTitle}>Informations commerciales</Text>
    <View style={styles.row}><Text style={styles.label}>Libellé</Text><Text style={styles.value}>{produit.donnees_commerciales.libelle || 'Non renseigné'}</Text></View>
    <View style={styles.row}><Text style={styles.label}>Description</Text><Text style={styles.value}>{produit.donnees_commerciales.description || 'Aucune description'}</Text></View>
    <View style={styles.row}><Text style={styles.label}>Prix de référence</Text><Text style={styles.value}>{produit.donnees_commerciales.prix_reference ?? 'Non renseigné'}</Text></View>
    {produit.donnees_commerciales.reference && <View style={styles.row}><Text style={styles.label}>Référence Dolibarr</Text><Text style={styles.value}>{produit.donnees_commerciales.reference}</Text></View>}
    <Text style={styles.sectionTitle}>Traçabilité et caractéristiques PHAOS</Text>
    {lignes.filter(([, v]) => v !== undefined && v !== null).map(([label, value]) => <View key={label} style={styles.row}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text></View>)}
    <Text style={styles.sectionTitle}>Historique et traçabilité</Text>
    <ProductHistoryTimeline evenements={historique} chargement={historiqueEnCours} erreur={erreurHistorique} />
  </ScrollView>;
}
const styles = StyleSheet.create({ container: { padding: 20, gap: 10 }, center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 12 }, title: { fontSize: 24, fontWeight: '700', marginBottom: 12 }, sectionTitle: { fontSize: 18, fontWeight: '700', marginTop: 10 }, notice: { backgroundColor: '#fffbeb', borderColor: '#fcd34d', borderWidth: 1, borderRadius: 10, padding: 14 }, noticeText: { color: '#78350f' }, row: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, padding: 14 }, label: { color: '#64748b', fontSize: 13 }, value: { fontSize: 16, fontWeight: '600', marginTop: 4 } });
