import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import {
  ecouterStatutSynchronisation,
  lireStatutSynchronisation,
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
    <View accessibilityLiveRegion="polite" style={[styles.banner, { backgroundColor: fond }]}>
      {status.synchronisationEnCours
        ? <ActivityIndicator size="small" color={couleur} />
        : <View style={[styles.indicator, { backgroundColor: couleur }]} />}
      <Text style={[styles.network, { color: couleur }]}>{reseau}</Text>
      {status.enAttente > 0 && (
        <Text style={[styles.pending, { color: couleur }]}>
          {status.enAttente} distribution{status.enAttente > 1 ? 's' : ''} en attente
        </Text>
      )}
      {status.synchronisationEnCours && <Text style={[styles.pending, { color: couleur }]}>Synchronisation…</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { minHeight: 38, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  indicator: { width: 8, height: 8, borderRadius: 4 },
  network: { fontSize: 12, fontWeight: '800' },
  pending: { marginLeft: 'auto', fontSize: 12, fontWeight: '600' },
});
