import { Linking, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { ProductHistoryEvent } from '../services/produits.api';

interface ProductHistoryTimelineProps {
  evenements: ProductHistoryEvent[];
  chargement?: boolean;
  erreur?: string;
}

const icones: Record<string, string> = {
  creation_produit: '📦',
  importation: '⬇️',
  generation_qr: '▦',
  activation_qr: '✓',
  controle_inventaire: '☑',
  anomalie_inventaire: '⚠',
  resolution_anomalie: '✔',
  transfert: '⇄',
  distribution: '➜',
};

const estAnomalie = (evenement: ProductHistoryEvent) =>
  evenement.nature_evenement === 'anomalie_inventaire';

export default function ProductHistoryTimeline({
  evenements,
  chargement = false,
  erreur = '',
}: ProductHistoryTimelineProps) {
  if (chargement) return <Text style={styles.information}>Chargement de l’historique…</Text>;
  if (erreur) return <Text accessibilityRole="alert" style={styles.erreur}>{erreur}</Text>;
  if (!evenements.length) return <Text style={styles.information}>Aucun événement de traçabilité enregistré.</Text>;

  return <View style={styles.timeline}>
    {evenements.map((evenement, index) => {
      const anomalie = estAnomalie(evenement);
      const resolution = evenement.nature_evenement === 'resolution_anomalie';
      return <View key={evenement.id} style={styles.item}>
        <View style={styles.axe}>
          <View style={[styles.icone, anomalie ? styles.iconeAnomalie : resolution ? styles.iconeResolution : null]}>
            <Text style={styles.glyphe}>{icones[evenement.nature_evenement] || '•'}</Text>
          </View>
          {index < evenements.length - 1 && <View style={styles.ligne} />}
        </View>
        <View style={[styles.carte, anomalie ? styles.carteAnomalie : resolution ? styles.carteResolution : null]}>
          <View style={styles.titreLigne}>
            <Text style={styles.titre}>{evenement.libelle}</Text>
            {!!evenement.statut_resultant && <Text style={[styles.badge, anomalie ? styles.badgeAnomalie : resolution ? styles.badgeResolution : null]}>{evenement.statut_resultant}</Text>}
          </View>
          <Text style={styles.date}>{new Date(evenement.horodatage).toLocaleString('fr-FR')}</Text>
          <Text style={styles.meta}>Acteur : {evenement.acteur_responsable || 'Non renseigné'}</Text>
          <Text style={styles.meta}>Lieu : {evenement.localisation || 'Non renseigné'}</Text>
          {!!evenement.description && <Text style={styles.description}>{evenement.description}</Text>}
          {!!evenement.preuves.length && <View style={styles.preuves}>
            {evenement.preuves.map((preuve) => <Pressable key={preuve.id} accessibilityRole="link"
              accessibilityLabel={`Ouvrir la pièce justificative, ${preuve.type_mime}`}
              onPress={() => void Linking.openURL(preuve.url_fichier)} style={styles.preuve}>
              {preuve.type_mime.startsWith('image/')
                ? <Image source={{ uri: preuve.url_fichier }} style={styles.apercu} />
                : <View style={[styles.apercu, styles.apercuDocument]}><Text style={styles.apercuTexte}>DOC</Text></View>}
              <Text style={styles.lienPreuve}>Ouvrir{preuve.type_mime.startsWith('image/') ? ' la photo' : ' le document'}</Text>
            </Pressable>)}
          </View>}
        </View>
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  timeline: { gap: 0 },
  item: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  axe: { width: 34, alignItems: 'center' },
  icone: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: '#2563eb', backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  iconeAnomalie: { borderColor: '#dc2626', backgroundColor: '#fef2f2' },
  iconeResolution: { borderColor: '#059669', backgroundColor: '#ecfdf5' },
  glyphe: { fontSize: 15, color: '#1e3a8a', fontWeight: '700' },
  ligne: { position: 'absolute', top: 30, bottom: -4, width: 2, backgroundColor: '#cbd5e1' },
  carte: { flex: 1, marginBottom: 16, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 12, padding: 14, backgroundColor: '#fff' },
  carteAnomalie: { borderColor: '#fca5a5', backgroundColor: '#fff7f7' },
  carteResolution: { borderColor: '#6ee7b7', backgroundColor: '#f0fdf4' },
  titreLigne: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  titre: { flex: 1, fontSize: 15, fontWeight: '700', color: '#0f172a' },
  badge: { overflow: 'hidden', borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4, backgroundColor: '#e2e8f0', color: '#334155', fontSize: 11, fontWeight: '700' },
  badgeAnomalie: { backgroundColor: '#fecaca', color: '#7f1d1d' },
  badgeResolution: { backgroundColor: '#a7f3d0', color: '#064e3b' },
  date: { marginTop: 6, marginBottom: 8, color: '#475569', fontSize: 12 },
  meta: { marginTop: 3, color: '#334155', fontSize: 13 },
  description: { marginTop: 9, color: '#334155', fontSize: 13, lineHeight: 18 },
  preuves: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  preuve: { width: 92, gap: 4 },
  apercu: { width: 84, height: 64, borderRadius: 7, backgroundColor: '#e2e8f0' },
  apercuDocument: { alignItems: 'center', justifyContent: 'center' },
  apercuTexte: { color: '#475569', fontWeight: '700' },
  lienPreuve: { color: '#1d4ed8', fontSize: 12, fontWeight: '600' },
  information: { paddingVertical: 12, color: '#64748b' },
  erreur: { paddingVertical: 12, color: '#be123c' },
});
