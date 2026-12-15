import { useEffect, useMemo, useState } from 'react';
import { Button, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { produitsApi, COULEURS_MOUVEMENT, LIBELLES_INCIDENT, type ProduitDetails, type ProductHistoryEvent } from '../services/produits.api';
import ProductHistoryTimeline from '../components/ProductHistoryTimeline';
import { useAuthStore } from '../store/auth.store';
import { SubscriptionBlockedBanner } from '../components/SubscriptionBlockedBanner';
import { SkeletonChronologie, SkeletonFiche } from '../components/ui/Skeleton';

const ICONE_FOYER = require('../../assets/icones/icons8-foyer-48.png');

const MESSAGE_ACCES_REFUSE = 'Accès refusé : produit rattaché à une autre organisation';

interface ProduitDetailScreenProps {
  route?: { params?: { id?: string; produitId?: string } };
}

export default function ProduitDetailScreen({ route }: ProduitDetailScreenProps = {}) {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const produitId = id || route?.params?.id || route?.params?.produitId || '';
  const [produit, setProduit] = useState<ProduitDetails | null>(null);
  const [erreur, setErreur] = useState('');
  const [historique, setHistorique] = useState<ProductHistoryEvent[]>([]);
  const [historiqueEnCours, setHistoriqueEnCours] = useState(true);
  const [erreurHistorique, setErreurHistorique] = useState('');
  const [historiqueOuvert, setHistoriqueOuvert] = useState(false);
  const subscriptionBlocked = useAuthStore((s) => s.subscriptionBlocked);
  const subscriptionBlockedMessage = useAuthStore((s) => s.subscriptionBlockedMessage);
  const clearSubscriptionBlocked = useAuthStore((s) => s.clearSubscriptionBlocked);

  useEffect(() => {
    if (subscriptionBlocked) {
      setHistoriqueEnCours(false);
      return;
    }
    let actif = true;
    setProduit(null);
    setErreur('');
    setHistorique([]);
    setHistoriqueEnCours(true);
    setErreurHistorique('');
    produitsApi.obtenir(produitId)
      .then((fiche) => { if (actif) setProduit(fiche); })
      .catch((e: Error) => { if (actif) setErreur(e.message === MESSAGE_ACCES_REFUSE ? MESSAGE_ACCES_REFUSE : e.message); });
    produitsApi.obtenirHistorique(produitId)
      .then((events) => { if (actif) setHistorique(events); })
      .catch((e: Error) => { if (actif) setErreurHistorique(e.message); })
      .finally(() => { if (actif) setHistoriqueEnCours(false); });
    return () => { actif = false; };
  }, [produitId, subscriptionBlocked]);

  const preuves = useMemo(() => historique.flatMap((event) => event.preuves), [historique]);
  if (subscriptionBlocked) {
    return (
      <View style={styles.container}>
        <SubscriptionBlockedBanner
          blocked={subscriptionBlocked}
          message={subscriptionBlockedMessage ?? undefined}
          onRetry={clearSubscriptionBlocked}
        />
      </View>
    );
  }
  if (erreur) return <View style={styles.center}>
    <Text accessibilityRole="alert" style={styles.error}>{erreur}</Text>
    <Button title="Retour au scan" onPress={() => router.replace('/products/scan')} />
  </View>;
  if (!produit) return <ScrollView><SkeletonFiche champs={7} libelle="Chargement de la fiche produit" /><View style={{ paddingHorizontal: 16 }}><SkeletonChronologie etapes={3} libelle="Chargement de l’historique" /></View></ScrollView>;

  const statut = (produit.statut_stock || 'Non renseigné').toLowerCase();
  const actionLabel = statut === 'distribue'
    ? 'Scanner un autre produit'
    : 'Scanner pour vérifier le stock';

  return <ScrollView contentContainerStyle={styles.container}>
    <Text style={styles.title}>Fiche équipement</Text>
    <View style={styles.hero}>
      <Image source={ICONE_FOYER} style={styles.foyerIcon} accessibilityIgnoresInvertColors accessibilityElementsHidden importantForAccessibility="no" />
      <Text style={styles.serialLabel}>Numéro de série</Text>
      <Text selectable style={styles.serial}>{produit.numero_serie}</Text>
      <Text style={styles.model}>{produit.modele}</Text>
      <View style={styles.status}><Text style={styles.statusText}>{produit.statut_stock || 'Statut inconnu'}</Text></View>
    </View>
    <Pressable accessibilityRole="button" style={styles.action} onPress={() => router.push('/products/scan')}>
      <Text style={styles.actionText}>{actionLabel}</Text>
    </Pressable>

    {produit.dolibarr_indisponible && <View accessibilityRole="alert" style={styles.notice}>
      <Text style={styles.noticeText}>{produit.message_information || 'Dolibarr indisponible ou non synchronisé. Les informations locales sont affichées.'}</Text>
    </View>}

    <Text style={styles.sectionTitle}>Informations clés</Text>
    <View style={styles.row}><Text style={styles.label}>Localisation / lot</Text><Text style={styles.value}>{produit.lotProduit?.code_lot || produit.reference_lot || 'Non renseigné'}</Text></View>
    <View style={styles.row}><Text style={styles.label}>Catégorie</Text><Text style={styles.value}>{produit.categorie || 'Non renseignée'}</Text></View>
    <View style={styles.row}><Text style={styles.label}>Conformité</Text><Text style={styles.value}>{produit.statut_conformite || 'Non renseignée'}</Text></View>
    <View style={styles.row}><Text style={styles.label}>Libellé commercial</Text><Text style={styles.value}>{produit.donnees_commerciales.libelle || 'Non synchronisé'}</Text></View>
    <View style={styles.row}><Text style={styles.label}>Prix de référence</Text><Text style={styles.value}>{produit.donnees_commerciales.prix_reference ?? 'Non renseigné'}</Text></View>
    {!!produit.donnees_commerciales.description && <View style={styles.row}><Text style={styles.label}>Description</Text><Text style={styles.value}>{produit.donnees_commerciales.description}</Text></View>}
    {produit.situation && <>
      <Text style={styles.sectionTitle}>Situation actuelle</Text>
      <View style={styles.row}><Text style={styles.label}>Bénéficiaire actuel</Text><Text style={styles.value}>{produit.situation.possesseur ? `${produit.situation.possesseur.nom} (${produit.situation.possesseur.type})` : 'Aucun (stock PHAOS / retourné / rebut)'}</Text></View>
      <View style={styles.row}><Text style={styles.label}>Dernier mouvement</Text>{produit.situation.dernier_mouvement ? (() => {
        const m = produit.situation.dernier_mouvement;
        const c = COULEURS_MOUVEMENT[m.type] ?? { bg: '#f1f5f9', border: '#cbd5e1', text: '#334155' };
        return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
          <View style={{ backgroundColor: c.bg, borderColor: c.border, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}><Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>{m.type}</Text></View>
          <Text style={{ color: '#64748b' }}>{new Date(m.date).toLocaleDateString('fr-FR')}</Text>
        </View>;
      })() : <Text style={styles.value}>Aucun mouvement</Text>}</View>
      {!!produit.situation.dernier_mouvement && <View style={styles.row}><Text style={styles.label}>Responsable du mouvement</Text><Text style={styles.value}>{`${produit.situation.dernier_mouvement.responsable ?? 'Non renseigné'} — ${produit.situation.dernier_mouvement.fonction_responsable}`}</Text></View>}
      <View style={styles.row}><Text style={styles.label}>Garantie</Text><Text style={styles.value}>{produit.situation.garantie ? `${produit.situation.garantie.statut === 'actif' ? 'Active' : 'Expirée'} · ${Math.round(produit.situation.garantie.pourcentage_restant)} % restant · expire le ${new Date(produit.situation.garantie.date_expiration).toLocaleDateString('fr-FR')}` : produit.situation.dernier_mouvement?.type === 'Rebut' ? 'Sans garantie — produit rebuté' : produit.situation.dernier_mouvement?.type === 'Retour' ? 'Sans garantie — produit retourné' : 'Aucune garantie activée'}</Text></View>
      {!!produit.situation.incident && <View style={[styles.row, { borderColor: '#fca5a5', backgroundColor: '#fef2f2' }]}><Text style={styles.label}>Incident signalé</Text><Text style={[styles.value, { color: '#991b1b' }]}>{`${(produit.situation.incident.detail && LIBELLES_INCIDENT[produit.situation.incident.detail]) || produit.situation.incident.detail || 'Incident'} · ${new Date(produit.situation.incident.date).toLocaleDateString('fr-FR')}`}</Text></View>}
    </>}
    {!!produit.codeQr?.code && <View style={styles.row}><Text style={styles.label}>Code QR</Text><Text selectable style={styles.value}>{produit.codeQr.code}</Text></View>}

    <Pressable style={styles.historyToggle} onPress={() => setHistoriqueOuvert((ouvert) => !ouvert)}>
      <Text style={styles.sectionTitle}>Historique et preuves</Text><Text style={styles.link}>{historiqueOuvert ? 'Masquer' : `Afficher (${historique.length})`}</Text>
    </Pressable>
    {historiqueOuvert && <>
      {preuves.length > 0 && <View style={styles.proofs}>
        <Text style={styles.label}>Pièces justificatives</Text>
        {preuves.map((preuve) => <Pressable key={preuve.id} onPress={() => void Linking.openURL(preuve.url_fichier)}>
          <Text style={styles.link}>{preuve.type_source} · Ouvrir le document</Text>
        </Pressable>)}
      </View>}
      <ProductHistoryTimeline evenements={historique} chargement={historiqueEnCours} erreur={erreurHistorique} />
    </>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 10, backgroundColor: '#fff' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 16 },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 4 },
  hero: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 14, padding: 18, gap: 5 },
  foyerIcon: { width: 48, height: 48, marginBottom: 4 },
  serialLabel: { color: '#64748b', fontSize: 13 }, serial: { fontSize: 23, fontWeight: '800', color: '#0f172a' },
  model: { color: '#475569', fontSize: 16 }, status: { alignSelf: 'flex-start', backgroundColor: '#dbeafe', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, marginTop: 5 },
  statusText: { color: '#1e40af', fontWeight: '700' }, action: { padding: 14, borderRadius: 10, backgroundColor: '#1d4ed8', alignItems: 'center' }, actionText: { color: '#fff', fontWeight: '700' },
  error: { color: '#991b1b', textAlign: 'center', backgroundColor: '#fef2f2', padding: 14, borderRadius: 10 },
  sectionTitle: { fontSize: 18, fontWeight: '700', marginTop: 10 },
  notice: { backgroundColor: '#fffbeb', borderColor: '#fcd34d', borderWidth: 1, borderRadius: 10, padding: 14 }, noticeText: { color: '#78350f' },
  row: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, padding: 14 }, label: { color: '#64748b', fontSize: 13 }, value: { fontSize: 16, fontWeight: '600', marginTop: 4 },
  historyToggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, link: { color: '#1d4ed8', marginTop: 8, fontWeight: '600' }, proofs: { gap: 5, borderRadius: 10, backgroundColor: '#f8fafc', padding: 14 },
});
