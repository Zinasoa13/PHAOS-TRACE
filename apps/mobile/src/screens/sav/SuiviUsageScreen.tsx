import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useGeolocation } from '../../hooks/useGeolocation';
import { estAgentTerrainPhaos } from '../../navigation/roleRoutes';
import {
  savApi,
  type CategorieSuiviUsage,
  type DetailIncidentSAV,
  type DetailUtilisationSAV,
  type MenageBeneficiaireOption,
} from '../../services/sav.api';
import { useAuthStore } from '../../store/auth.store';
import { compresserImages } from '../../utils/imageCompression';
import { InfosGarantie } from '../../components/sav/InfosGarantie';
import { ScanProduitInline } from '../../components/produit/ScanProduitInline';
import {
  DONNEES_DECISION_VIDES,
  FormulaireDecisionSav,
  validerDecisionSav,
  type DecisionSav,
  type DonneesDecisionSav,
} from '../../components/sav/FormulaireDecisionSav';

const OPTIONS_DECISION: Array<{ value: DecisionSav; label: string }> = [
  { value: 'RETOUR', label: 'Retour' },
  { value: 'REBUT', label: 'Rebut' },
];

const OPTIONS_UTILISATION: Array<{
  value: DetailUtilisationSAV;
  label: string;
}> = [
  {
    value: 'utilise_regulierement_partiellement',
    label: 'Utilisé régulièrement / partiellement',
  },
  { value: 'mauvaises_pratiques', label: "Mauvaises pratiques d'usage" },
  { value: 'jamais_utilise', label: 'Jamais utilisé' },
];

const OPTIONS_INCIDENT: Array<{
  value: DetailIncidentSAV;
  label: string;
}> = [
  { value: 'casse', label: 'Casse' },
  { value: 'defaut_fabrication', label: 'Défaut de fabrication' },
  {
    value: 'inadaptation_marmites_locales',
    label: 'Inadaptation aux habitudes culinaires / marmites locales',
  },
  { value: 'poignee_desserree', label: 'Poignée desserrée' },
  { value: 'allumage_difficile', label: 'Allumage difficile' },
];

export const SuiviUsageScreen: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const autorise = useMemo(
    () =>
      estAgentTerrainPhaos(
        user?.role?.nom,
        user?.type_agent,
        user?.sous_role,
      ),
    [user],
  );

  const {
    coordonnees,
    enChargement: gpsLoading,
    erreur: gpsError,
    rafraichirPosition,
  } = useGeolocation();

  const [menages, setMenages] = useState<MenageBeneficiaireOption[]>([]);
  const [loadingMenages, setLoadingMenages] = useState(true);
  const [selectedMenage, setSelectedMenage] =
    useState<MenageBeneficiaireOption | null>(null);
  const [numeroSerie, setNumeroSerie] = useState('');

  const [sensibilisationRealisee, setSensibilisationRealisee] = useState(false);
  const [categorieSuivi, setCategorieSuivi] =
    useState<CategorieSuiviUsage>('utilisation');
  const [detailUtilisation, setDetailUtilisation] =
    useState<DetailUtilisationSAV>('utilise_regulierement_partiellement');
  const [detailIncident, setDetailIncident] =
    useState<DetailIncidentSAV>('casse');
  const [satisfactionEtoiles, setSatisfactionEtoiles] = useState<number>(5);
  const [decision, setDecision] = useState<DecisionSav | null>(null);
  const [donneesDecision, setDonneesDecision] =
    useState<DonneesDecisionSav>(DONNEES_DECISION_VIDES);
  // Retour / rebut déjà enregistré pour ce produit lors d'une tentative
  // précédente (si le suivi d'usage a échoué ensuite) : on ne le recrée pas.
  const decisionEnregistree = useRef<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);

  const chargerMenages = useCallback(async () => {
    setLoadingMenages(true);
    try {
      const list = await savApi.listerMenagesBeneficiaires();
      setMenages(list);
      if (list.length > 0 && !selectedMenage) {
        setSelectedMenage(list[0]);
        if (list[0].numero_serie) {
          setNumeroSerie(list[0].numero_serie);
        }
      }
    } finally {
      setLoadingMenages(false);
    }
  }, [selectedMenage]);

  useEffect(() => {
    if (autorise) {
      void chargerMenages();
    }
  }, [autorise, chargerMenages]);

  if (!autorise) {
    return (
      <View style={styles.blockedContainer}>
        <Text style={styles.blockedTitle}>Accès restreint — Profil PHAOS</Text>
        <Text style={styles.blockedText}>
          Seul un Agent terrain simple sous profil PHAOS peut enregistrer un
          suivi d&apos;usage SAV.
        </Text>
      </View>
    );
  }

  const handleSelectMenage = (m: MenageBeneficiaireOption) => {
    setSelectedMenage(m);
    if (m.numero_serie) {
      setNumeroSerie(m.numero_serie);
    }
  };

  const handleSoumettre = async () => {
    setErreur(null);
    setSucces(null);

    if (!selectedMenage) {
      setErreur('Veuillez sélectionner un ménage bénéficiaire.');
      return;
    }
    if (!selectedMenage.produit_id && !numeroSerie.trim()) {
      setErreur('Veuillez renseigner le numéro de série du foyer.');
      return;
    }
    if (decision) {
      if (!numeroSerie.trim()) {
        setErreur(
          'Le numéro de série du produit est requis pour un retour ou un rebut.',
        );
        return;
      }
      const erreurDecision = validerDecisionSav(decision, donneesDecision);
      if (erreurDecision) {
        setErreur(erreurDecision);
        return;
      }
    }

    let position = coordonnees;
    if (!position) {
      await rafraichirPosition();
      position = coordonnees;
    }
    if (!position) {
      setErreur(
        'Position GPS introuvable. Activez la géolocalisation et réessayez.',
      );
      return;
    }

    setSubmitting(true);
    let messageDecision: string | null = null;
    try {
      // 1. Décision prise : enregistrement du mouvement Retour / Rebut.
      const cleDecision = decision ? `${decision}:${numeroSerie.trim()}` : null;
      if (decision && donneesDecision.entrepotId && cleDecision !== decisionEnregistree.current) {
        const compressees = await compresserImages(donneesDecision.photos);
        const payloadDecision = {
          numero_serie: numeroSerie.trim(),
          motif: donneesDecision.motif.trim(),
          entrepot_id: donneesDecision.entrepotId,
          latitude: position.latitude,
          longitude: position.longitude,
          photos: compressees.map((p) => ({
            id: p.id,
            uri: p.uri,
            type_mime: p.type_mime,
          })),
        };
        const resDecision =
          decision === 'RETOUR'
            ? await savApi.creerRetour(payloadDecision)
            : await savApi.creerRebut(payloadDecision);
        decisionEnregistree.current = cleDecision;
        messageDecision =
          resDecision.message ||
          (decision === 'RETOUR'
            ? 'Retour produit SAV enregistré et réintégré en stock.'
            : 'Produit mis au rebut et bloqué définitivement.');
      }

      // 2. Suivi d'usage.
      const res = await savApi.creerSuiviUsage({
        produit_id: selectedMenage.produit_id ?? undefined,
        numero_serie: numeroSerie.trim() || undefined,
        id_menage: selectedMenage.id_menage,
        nom_menage: selectedMenage.nom_menage,
        sensibilisation_realisee: sensibilisationRealisee,
        categorie_suivi: categorieSuivi,
        detail_utilisation:
          categorieSuivi === 'utilisation' ? detailUtilisation : undefined,
        detail_incident:
          categorieSuivi === 'incident' ? detailIncident : undefined,
        satisfaction_etoiles: satisfactionEtoiles,
        latitude: position.latitude,
        longitude: position.longitude,
        date_suivi: new Date().toISOString(),
      });

      const msg = [
        res.message || "Suivi d'usage SAV enregistré avec succès.",
        messageDecision,
      ]
        .filter(Boolean)
        .join('\n');
      setSucces(msg);
      Alert.alert("Suivi d'usage enregistré", msg);
      setDecision(null);
      setDonneesDecision(DONNEES_DECISION_VIDES);
      decisionEnregistree.current = null;
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Erreur lors de l'enregistrement du suivi d'usage.";
      setErreur(
        messageDecision
          ? `${messageDecision}\nMais le suivi d'usage n'a pas pu être enregistré : ${message}`
          : message,
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.badge}>
        <Text style={styles.badgeText}>AGENT TERRAIN SIMPLE • SUIVI D&apos;USAGE</Text>
      </View>
      <Text style={styles.title}>Suivi d&apos;usage SAV</Text>
      <Text style={styles.subtitle}>
        Évaluez l&apos;utilisation du foyer chez le ménage bénéficiaire, la
        sensibilisation et la satisfaction client.
      </Text>

      {erreur ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{erreur}</Text>
        </View>
      ) : null}

      {succes ? (
        <View style={styles.successBox}>
          <Text style={styles.successText}>{succes}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>
            1. Ménage bénéficiaire ({menages.length}) *
          </Text>
          <TouchableOpacity onPress={() => void chargerMenages()}>
            <Text style={styles.link}>Actualiser</Text>
          </TouchableOpacity>
        </View>

        {loadingMenages ? (
          <ActivityIndicator style={{ marginVertical: 12 }} />
        ) : menages.length === 0 ? (
          <Text style={styles.muted}>
            Aucun ménage bénéficiaire avec équipement enregistré.
          </Text>
        ) : (
          <View style={{ gap: 8 }}>
            {menages.map((m) => {
              const active = selectedMenage?.id_menage === m.id_menage;
              return (
                <TouchableOpacity
                  key={m.id_menage}
                  onPress={() => handleSelectMenage(m)}
                  style={[
                    styles.menageItem,
                    active && styles.menageItemSelected,
                  ]}
                >
                  <Text style={styles.menageTitle}>
                    {m.id_menage} - {m.nom_menage}
                  </Text>
                  {m.numero_serie ? (
                    <Text style={styles.menageMeta}>
                      Foyer : {m.numero_serie}
                    </Text>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <Text style={styles.label}>Numéro de série du foyer</Text>
        <ScanProduitInline onNumeroSerie={setNumeroSerie} />
        <TextInput
          style={styles.input}
          value={numeroSerie}
          onChangeText={setNumeroSerie}
          placeholder="ex: PT-002-000077"
          autoCapitalize="characters"
        />
        <InfosGarantie numeroSerie={numeroSerie} />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>2. Sensibilisation</Text>
        <TouchableOpacity
          onPress={() => setSensibilisationRealisee((prev) => !prev)}
          style={[
            styles.toggleBtn,
            sensibilisationRealisee && styles.toggleBtnActive,
          ]}
        >
          <Text
            style={[
              styles.toggleBtnText,
              sensibilisationRealisee && styles.toggleBtnTextActive,
            ]}
          >
            {sensibilisationRealisee
              ? '✓ Sensibilisation réalisée (Actif)'
              : 'Sensibilisation réalisée (Inactif — appuyer pour valider)'}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>3. Constat sur le terrain *</Text>
        <View style={styles.segmentRow}>
          <TouchableOpacity
            onPress={() => setCategorieSuivi('utilisation')}
            style={[
              styles.segmentBtn,
              categorieSuivi === 'utilisation' && styles.segmentBtnActive,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                categorieSuivi === 'utilisation' && styles.segmentTextActive,
              ]}
            >
              Utilisation
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setCategorieSuivi('incident')}
            style={[
              styles.segmentBtn,
              categorieSuivi === 'incident' && styles.segmentBtnActive,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                categorieSuivi === 'incident' && styles.segmentTextActive,
              ]}
            >
              Incident
            </Text>
          </TouchableOpacity>
        </View>

        {categorieSuivi === 'utilisation' ? (
          <View style={{ gap: 8, marginTop: 8 }}>
            {OPTIONS_UTILISATION.map((opt) => {
              const selected = detailUtilisation === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  onPress={() => setDetailUtilisation(opt.value)}
                  style={[
                    styles.optionItem,
                    selected && styles.optionItemSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.optionText,
                      selected && styles.optionTextSelected,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <View style={{ gap: 8, marginTop: 8 }}>
            {OPTIONS_INCIDENT.map((opt) => {
              const selected = detailIncident === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  onPress={() => setDetailIncident(opt.value)}
                  style={[
                    styles.optionItem,
                    selected && styles.optionItemSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.optionText,
                      selected && styles.optionTextSelected,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>4. Décision prise</Text>
        <Text style={styles.muted}>
          Facultatif : choisissez Retour ou Rebut pour enregistrer le mouvement
          SAV avec ce suivi.
        </Text>
        <View style={styles.segmentRow}>
          {OPTIONS_DECISION.map((opt) => {
            const actif = decision === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                onPress={() => {
                  // Toucher à nouveau la décision active l'annule.
                  setDecision(actif ? null : opt.value);
                  setDonneesDecision(DONNEES_DECISION_VIDES);
                  decisionEnregistree.current = null;
                }}
                style={[
                  styles.segmentBtn,
                  actif &&
                    (opt.value === 'RETOUR'
                      ? styles.decisionRetourActive
                      : styles.decisionRebutActive),
                ]}
              >
                <Text style={[styles.segmentText, actif && styles.segmentTextActive]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {decision ? (
          <FormulaireDecisionSav
            key={decision}
            decision={decision}
            valeur={donneesDecision}
            onChange={setDonneesDecision}
          />
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          5. Rating satisfaction client ({satisfactionEtoiles}/5) *
        </Text>
        <View style={styles.starsRow}>
          {[1, 2, 3, 4, 5].map((star) => (
            <TouchableOpacity
              key={star}
              onPress={() => setSatisfactionEtoiles(star)}
              style={styles.starBtn}
            >
              <Text
                style={[
                  styles.starText,
                  star <= satisfactionEtoiles && styles.starTextActive,
                ]}
              >
                ★
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>6. GPS certifié (auto)</Text>
          <TouchableOpacity onPress={() => void rafraichirPosition()}>
            <Text style={styles.link}>Actualiser</Text>
          </TouchableOpacity>
        </View>
        {gpsLoading ? (
          <ActivityIndicator />
        ) : coordonnees ? (
          <Text style={styles.gpsText}>
            {coordonnees.latitude.toFixed(6)}, {coordonnees.longitude.toFixed(6)}
          </Text>
        ) : (
          <Text style={styles.errorText}>
            {gpsError || 'Signal GPS en cours d’acquisition…'}
          </Text>
        )}
      </View>

      <TouchableOpacity
        style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
        disabled={submitting}
        onPress={() => void handleSoumettre()}
      >
        {submitting ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.submitBtnText}>Valider le suivi d&apos;usage</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
};

export default SuiviUsageScreen;

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, backgroundColor: '#F8FAFC', paddingBottom: 40 },
  blockedContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 10 },
  blockedTitle: { fontSize: 18, fontWeight: '700', color: '#991B1B' },
  blockedText: { fontSize: 14, color: '#475569', textAlign: 'center' },
  badge: { alignSelf: 'flex-start', backgroundColor: '#DBEAFE', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  badgeText: { color: '#1E40AF', fontSize: 11, fontWeight: '700' },
  title: { fontSize: 22, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontSize: 13, color: '#475569' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#E2E8F0', gap: 8 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  label: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 6 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 14, backgroundColor: '#FFFFFF' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: '#2563EB', fontSize: 13, fontWeight: '600' },
  muted: { fontSize: 13, color: '#64748B', fontStyle: 'italic' },
  menageItem: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 10, gap: 2 },
  menageItemSelected: { borderColor: '#2563EB', backgroundColor: '#EFF6FF' },
  menageTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  menageMeta: { fontSize: 12, color: '#475569' },
  toggleBtn: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 12, alignItems: 'center', backgroundColor: '#F8FAFC' },
  toggleBtnActive: { borderColor: '#16A34A', backgroundColor: '#DCFCE7' },
  toggleBtnText: { fontSize: 13, fontWeight: '600', color: '#475569' },
  toggleBtnTextActive: { color: '#15803D' },
  segmentRow: { flexDirection: 'row', gap: 8 },
  segmentBtn: { flex: 1, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, paddingVertical: 10, alignItems: 'center', backgroundColor: '#F8FAFC' },
  segmentBtnActive: { borderColor: '#2563EB', backgroundColor: '#2563EB' },
  segmentText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  segmentTextActive: { color: '#FFFFFF' },
  decisionRetourActive: { borderColor: '#EA580C', backgroundColor: '#EA580C' },
  decisionRebutActive: { borderColor: '#DC2626', backgroundColor: '#DC2626' },
  optionItem: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10 },
  optionItemSelected: { borderColor: '#2563EB', backgroundColor: '#EFF6FF' },
  optionText: { fontSize: 13, color: '#0F172A' },
  optionTextSelected: { fontWeight: '700', color: '#1D4ED8' },
  starsRow: { flexDirection: 'row', gap: 10, justifyContent: 'center', paddingVertical: 4 },
  starBtn: { padding: 4 },
  starText: { fontSize: 32, color: '#CBD5E1' },
  starTextActive: { color: '#F59E0B' },
  gpsText: { fontSize: 13, fontWeight: '600', color: '#166534' },
  errorBox: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5', borderWidth: 1, borderRadius: 10, padding: 12 },
  errorText: { color: '#991B1B', fontSize: 13 },
  successBox: { backgroundColor: '#ECFDF5', borderColor: '#6EE7B7', borderWidth: 1, borderRadius: 10, padding: 12 },
  successText: { color: '#065F46', fontSize: 13, fontWeight: '600' },
  submitBtn: { backgroundColor: '#2563EB', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  submitBtnDisabled: { opacity: 0.45 },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
