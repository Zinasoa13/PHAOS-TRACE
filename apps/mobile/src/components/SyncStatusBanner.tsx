import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ecouterStatutSynchronisation,
  lireStatutSynchronisation,
  synchroniserDistributions,
  type DistributionSyncStatus,
} from '../services/distribution-sync.service';

export default function SyncStatusBanner() {
  const [status, setStatus] = useState<DistributionSyncStatus>(lireStatutSynchronisation());

  useEffect(() => {
    const unsubscribe = ecouterStatutSynchronisation(setStatus);
    return unsubscribe;
  }, []);

  const couleur = status.enLigne ? '#166534' : '#92400e';
  const fond = status.enLigne ? '#dcfce7' : '#fef3c7';
  const reseau = status.enLigne === null ? 'Vérification du réseau…' : status.enLigne ? 'En ligne' : 'Hors ligne';

  return (
    <View accessibilityLiveRegion="polite" style={[styles.wrapper, { backgroundColor: fond }]}>
      <View style={styles.banner}>
        {status.synchronisationEnCours
          ? <ActivityIndicator size="small" color={couleur} />
          : <View style={[styles.indicator, { backgroundColor: couleur }]} />}
        <Text style={[styles.network, { color: couleur }]}>{reseau}</Text>
        {status.enAttente > 0 && (
          <Text style={[styles.pending, { color: couleur }]}>
            {status.enAttente} distribution{status.enAttente > 1 ? 's' : ''} en attente
          </Text>
        )}
        {status.enAttente > 0 && !status.synchronisationEnCours && (
          <Pressable onPress={() => void synchroniserDistributions(true)} style={[styles.syncBtn, { borderColor: couleur }]}>
            <Text style={[styles.syncBtnText, { color: couleur }]}>Synchroniser</Text>
          </Pressable>
        )}
        {status.synchronisationEnCours && <Text style={[styles.pending, { color: couleur }]}>Synchronisation…</Text>}
      </View>
      {!!status.dernierErreur && (
        <Text style={styles.errorText}>{status.dernierErreur}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { paddingHorizontal: 14, paddingVertical: 8 },
  banner: { minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  indicator: { width: 8, height: 8, borderRadius: 4 },
  network: { fontSize: 12, fontWeight: '800' },
  pending: { marginLeft: 'auto', fontSize: 12, fontWeight: '600' },
  syncBtn: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  syncBtnText: { fontSize: 11, fontWeight: '700' },
  errorText: { color: '#b91c1c', fontSize: 11, marginTop: 4 },
});
