import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  CameraPreuveModal,
  type PhotoPreuveItem,
} from '../CameraPreuveModal';
import {
  savApi,
  type EntrepriseEntrepotsItem,
} from '../../services/sav.api';
import { SkeletonPuces } from '../ui/Skeleton';

export type DecisionSav = 'RETOUR' | 'REBUT';

export interface DonneesDecisionSav {
  motif: string;
  entrepotId: string | null;
  photos: PhotoPreuveItem[];
}

export const DONNEES_DECISION_VIDES: DonneesDecisionSav = {
  motif: '',
  entrepotId: null,
  photos: [],
};

const TEXTES: Record<
  DecisionSav,
  {
    motif: string;
    motifPlaceholder: string;
    entrepot: string;
    photos: string;
    couleur: string;
    fond: string;
  }
> = {
  RETOUR: {
    motif: 'Motif du retour *',
    motifPlaceholder: "Décrivez l'état ou la raison du retour produit...",
    entrepot: "cochez l'entrepôt de retour (réintégration en stock) *",
    photos: "Photos d'état",
    couleur: '#EA580C',
    fond: '#FFF7ED',
  },
  REBUT: {
    motif: 'Motif technique de mise au rebut *',
    motifPlaceholder:
      "Détaillez l'avarie irréparable ou le défaut de fabrication...",
    entrepot: "cochez l'entrepôt concerné *",
    photos: 'Photos du dommage',
    couleur: '#DC2626',
    fond: '#FEF2F2',
  },
};

/** Clé d'un groupe d'entrepôts ('__sans__' pour ceux sans entreprise). */
function cleEntreprise(entreprise: EntrepriseEntrepotsItem): string {
  return entreprise.id ?? '__sans__';
}

/**
 * Contenu des anciens formulaires « Retour SAV » et « Rebut SAV », affiché
 * dans le suivi d'usage une fois la décision prise. Le numéro de série et la
 * position GPS sont ceux du suivi d'usage.
 */
export function FormulaireDecisionSav({
  decision,
  valeur,
  onChange,
}: {
  decision: DecisionSav;
  valeur: DonneesDecisionSav;
  onChange: (valeur: DonneesDecisionSav) => void;
}) {
  const textes = TEXTES[decision];
  const [entreprises, setEntreprises] = useState<EntrepriseEntrepotsItem[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [entrepriseCle, setEntrepriseCle] = useState<string | null>(null);
  const [cameraVisible, setCameraVisible] = useState(false);

  const charger = useCallback(async () => {
    setChargement(true);
    setErreur(null);
    try {
      setEntreprises(await savApi.listerEntreprisesEntrepots());
    } catch (err: unknown) {
      setErreur(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les entreprises et leurs entrepôts.',
      );
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  const entrepriseSelectionnee = useMemo(
    () => entreprises.find((e) => cleEntreprise(e) === entrepriseCle) ?? null,
    [entreprises, entrepriseCle],
  );

  const maj = (partiel: Partial<DonneesDecisionSav>) =>
    onChange({ ...valeur, ...partiel });

  const chipActif = { borderColor: textes.couleur, backgroundColor: textes.fond };

  return (
    <View style={[styles.bloc, { borderColor: textes.couleur }]}>
      <Text style={styles.label}>{textes.motif}</Text>
      <TextInput
        style={[styles.input, styles.textArea]}
        multiline
        value={valeur.motif}
        onChangeText={(motif) => maj({ motif })}
        placeholder={textes.motifPlaceholder}
      />

      <Text style={styles.label}>Entreprise *</Text>
      {chargement ? (
        <SkeletonPuces nombre={4} libelle="Chargement des entreprises et entrepôts" />
      ) : erreur ? (
        <View style={{ gap: 4 }}>
          <Text style={styles.errorText}>{erreur}</Text>
          <TouchableOpacity onPress={() => void charger()}>
            <Text style={[styles.link, { color: textes.couleur }]}>Réessayer</Text>
          </TouchableOpacity>
        </View>
      ) : entreprises.length === 0 ? (
        <Text style={styles.muted}>Aucune entreprise enregistrée.</Text>
      ) : (
        <View style={styles.chipRow}>
          {entreprises.map((entreprise) => {
            const cle = cleEntreprise(entreprise);
            const actif = cle === entrepriseCle;
            return (
              <TouchableOpacity
                key={cle}
                onPress={() => {
                  setEntrepriseCle(cle);
                  // Un seul entrepôt : il est coché d'office.
                  maj({
                    entrepotId:
                      entreprise.entrepots.length === 1
                        ? entreprise.entrepots[0].id
                        : null,
                  });
                }}
                style={[styles.chip, actif && chipActif]}
              >
                <Text
                  style={[styles.chipText, actif && { color: textes.couleur }]}
                >
                  {entreprise.nom} ({entreprise.entrepots.length})
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {entrepriseSelectionnee ? (
        <>
          <Text style={styles.label}>
            Entrepôts de {entrepriseSelectionnee.nom} — {textes.entrepot}
          </Text>
          {entrepriseSelectionnee.entrepots.length === 0 ? (
            <Text style={styles.muted}>
              Aucun entrepôt enregistré pour cette entreprise.
            </Text>
          ) : (
            entrepriseSelectionnee.entrepots.map((entrepot) => {
              const coche = entrepot.id === valeur.entrepotId;
              return (
                <TouchableOpacity
                  key={entrepot.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: coche }}
                  onPress={() => maj({ entrepotId: coche ? null : entrepot.id })}
                  style={[styles.entrepotItem, coche && chipActif]}
                >
                  <View
                    style={[
                      styles.checkbox,
                      coche && {
                        borderColor: textes.couleur,
                        backgroundColor: textes.couleur,
                      },
                    ]}
                  >
                    {coche ? <Text style={styles.checkboxCoche}>✓</Text> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.entrepotNom}>{entrepot.nom}</Text>
                    <Text style={styles.entrepotInfo}>
                      {[entrepot.code, entrepot.region].filter(Boolean).join(' · ')}
                      {entrepot.is_default ? ' · par défaut' : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </>
      ) : null}

      <View style={styles.rowBetween}>
        <Text style={styles.label}>
          {textes.photos} ({valeur.photos.length}) *
        </Text>
        <TouchableOpacity onPress={() => setCameraVisible(true)}>
          <Text style={[styles.link, { color: textes.couleur }]}>
            Prendre / Choisir photo
          </Text>
        </TouchableOpacity>
      </View>
      {valeur.photos.length > 0 ? (
        <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
          {valeur.photos.map((p) => (
            <Image key={p.id} source={{ uri: p.uri }} style={styles.thumbnail} />
          ))}
        </ScrollView>
      ) : (
        <Text style={styles.muted}>Aucune photo ajoutée.</Text>
      )}

      <CameraPreuveModal
        visible={cameraVisible}
        photos={valeur.photos}
        onChangePhotos={(photos) => maj({ photos })}
        onClose={() => setCameraVisible(false)}
      />
    </View>
  );
}

/** Message d'erreur si les données de la décision sont incomplètes, sinon null. */
export function validerDecisionSav(
  decision: DecisionSav,
  valeur: DonneesDecisionSav,
): string | null {
  if (!valeur.motif.trim()) {
    return decision === 'RETOUR'
      ? 'Le motif du retour est obligatoire.'
      : 'Le motif technique de mise au rebut est obligatoire.';
  }
  if (!valeur.entrepotId) {
    return decision === 'RETOUR'
      ? "Veuillez sélectionner l'entreprise et cocher l'entrepôt de retour."
      : "Veuillez sélectionner l'entreprise et cocher l'entrepôt concerné.";
  }
  if (valeur.photos.length === 0) {
    return decision === 'RETOUR'
      ? "Veuillez capturer au moins une photo attestant de l'état du matériel."
      : 'Veuillez capturer au moins une photo montrant clairement la détérioration.';
  }
  return null;
}

const styles = StyleSheet.create({
  bloc: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 8, marginTop: 4 },
  label: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 4 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 14, backgroundColor: '#FFFFFF' },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#F8FAFC' },
  chipText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { fontSize: 13, fontWeight: '600' },
  muted: { fontSize: 13, color: '#64748B', fontStyle: 'italic' },
  thumbnail: { width: 72, height: 72, borderRadius: 8 },
  entrepotItem: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, padding: 10, backgroundColor: '#F8FAFC' },
  entrepotNom: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  entrepotInfo: { fontSize: 12, color: '#64748B' },
  checkbox: { width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: '#94A3B8', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  checkboxCoche: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', lineHeight: 16 },
  errorText: { color: '#991B1B', fontSize: 13 },
});
