import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { TransfertExpeditionScreen } from '../../src/screens/TransfertExpeditionScreen';
import { TransfertReceptionScreen } from '../../src/screens/TransfertReceptionScreen';

type ModeTransfert = 'expedition' | 'reception';

/**
 * Onglet « Transfert » — Permet à l'agent de basculer entre :
 *  - Déclaration de départ (Expédition - Tâche 8.2)
 *  - Déclaration d'arrivée (Réception brouillon - Tâche 8.3)
 */
export default function TabTransfertScreen() {
  const [mode, setMode] = useState<ModeTransfert>('reception');

  return (
    <View style={styles.container}>
      {/* Sélecteur de mode */}
      <View style={styles.segmentContainer}>
        <TouchableOpacity
          style={[styles.segmentBtn, mode === 'reception' && styles.segmentBtnActive]}
          onPress={() => setMode('reception')}
        >
          <Text style={[styles.segmentTexte, mode === 'reception' && styles.segmentTexteActive]}>
            📥 Réception (Arrivée)
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segmentBtn, mode === 'expedition' && styles.segmentBtnActive]}
          onPress={() => setMode('expedition')}
        >
          <Text style={[styles.segmentTexte, mode === 'expedition' && styles.segmentTexteActive]}>
            🚚 Expédition (Départ)
          </Text>
        </TouchableOpacity>
      </View>

      {/* Écran actif */}
      <View style={styles.ecranConteneur}>
        {mode === 'reception' ? (
          <TransfertReceptionScreen />
        ) : (
          <TransfertExpeditionScreen />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a' },
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: '#1e293b',
    padding: 6,
    borderRadius: 12,
    marginHorizontal: 16,
    marginTop: 48,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  segmentBtnActive: {
    backgroundColor: '#2563eb',
  },
  segmentTexte: {
    color: '#94a3b8',
    fontWeight: '600',
    fontSize: 13,
  },
  segmentTexteActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  ecranConteneur: {
    flex: 1,
  },
});
