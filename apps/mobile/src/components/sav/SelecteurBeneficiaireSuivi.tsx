import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  savApi,
  type BeneficiaireSuiviOption,
  type TypeBeneficiaireSuivi,
} from '../../services/sav.api';
import { SkeletonListe } from '../ui/Skeleton';

/** Nombre d'éléments chargés par tranche (2 000 ménages = 100 tranches). */
const TAILLE_TRANCHE = 20;
const DELAI_RECHERCHE_MS = 350;

const LIBELLES: Record<TypeBeneficiaireSuivi, { pluriel: string; vide: string; recherche: string }> = {
  MENAGE: {
    pluriel: 'ménages',
    vide: 'Aucun ménage équipé (distribution ou vente agent) trouvé.',
    recherche: 'Nom, téléphone, fokontany, n° de série…',
  },
  ACHETEUR: {
    pluriel: 'acheteurs',
    vide: 'Aucun acheteur (vente finale par revendeur) trouvé.',
    recherche: 'Nom, téléphone, adresse, revendeur, n° de série…',
  },
};

const ORIGINES: Record<BeneficiaireSuiviOption['origine'], string> = {
  DISTRIBUTION: 'Distribution',
  VENTE_AGENT: 'Vente agent',
  VENTE_REVENDEUR: 'Vente revendeur',
  AUTRE: 'Équipé',
};

function formaterDate(valeur: string | null): string | null {
  if (!valeur) return null;
  const date = new Date(valeur);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('fr-FR');
}

interface EtatListe {
  items: BeneficiaireSuiviOption[];
  total: number;
  page: number;
  aSuivre: boolean;
}

const LISTE_VIDE: EtatListe = { items: [], total: 0, page: 0, aSuivre: false };

/**
 * Choix du foyer suivi : « Ménages » (bénéficiaires équipés par distribution
 * ou vente agent) ou « Acheteurs » (clients finaux des revendeurs). La liste
 * vient de la base, par tranches de 20, avec recherche côté serveur.
 */
export function SelecteurBeneficiaireSuivi({
  valeur,
  onChange,
}: {
  valeur: BeneficiaireSuiviOption | null;
  onChange: (beneficiaire: BeneficiaireSuiviOption | null) => void;
}) {
  const [type, setType] = useState<TypeBeneficiaireSuivi | null>(valeur?.type ?? null);
  const [saisie, setSaisie] = useState('');
  const [recherche, setRecherche] = useState('');
  const [liste, setListe] = useState<EtatListe>(LISTE_VIDE);
  const [premierChargement, setPremierChargement] = useState(false);
  const [suiteEnCours, setSuiteEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actualisation, setActualisation] = useState(0);
  // Ignore les réponses d'une recherche ou d'un type devenus obsolètes.
  const generation = useRef(0);

  useEffect(() => {
    const minuterie = setTimeout(() => setRecherche(saisie.trim()), DELAI_RECHERCHE_MS);
    return () => clearTimeout(minuterie);
  }, [saisie]);

  // Première tranche à chaque changement de type, de recherche ou actualisation.
  useEffect(() => {
    if (!type) return undefined;
    const numero = ++generation.current;
    const controleur = new AbortController();
    setPremierChargement(true);
    setErreur(null);
    setListe(LISTE_VIDE);
    savApi
      .listerBeneficiairesSuivi({
        type,
        search: recherche,
        page: 1,
        limit: TAILLE_TRANCHE,
        signal: controleur.signal,
      })
      .then((page) => {
        if (numero !== generation.current) return;
        setListe({ items: page.items, total: page.total, page: 1, aSuivre: page.a_suivre });
      })
      .catch((err: unknown) => {
        if (numero !== generation.current || controleur.signal.aborted) return;
        setErreur(err instanceof Error ? err.message : 'Chargement impossible.');
      })
      .finally(() => {
        if (numero === generation.current) setPremierChargement(false);
      });
    return () => controleur.abort();
  }, [type, recherche, actualisation]);

  const chargerTrancheSuivante = useCallback(async () => {
    if (!type || suiteEnCours || !liste.aSuivre) return;
    const numero = generation.current;
    setSuiteEnCours(true);
    setErreur(null);
    try {
      const page = await savApi.listerBeneficiairesSuivi({
        type,
        search: recherche,
        page: liste.page + 1,
        limit: TAILLE_TRANCHE,
      });
      if (numero !== generation.current) return;
      setListe((precedente) => {
        const dejaVus = new Set(precedente.items.map((b) => b.id));
        return {
          items: [...precedente.items, ...page.items.filter((b) => !dejaVus.has(b.id))],
          total: page.total,
          page: page.page,
          aSuivre: page.a_suivre,
        };
      });
    } catch (err: unknown) {
      if (numero === generation.current) {
        setErreur(err instanceof Error ? err.message : 'Chargement impossible.');
      }
    } finally {
      setSuiteEnCours(false);
    }
  }, [type, recherche, liste.aSuivre, liste.page, suiteEnCours]);

  const choisirType = (nouveau: TypeBeneficiaireSuivi) => {
    if (nouveau === type) return;
    setType(nouveau);
    setSaisie('');
    setRecherche('');
    if (valeur && valeur.type !== nouveau) onChange(null);
  };

  const libelles = type ? LIBELLES[type] : null;
  const restants = Math.max(0, liste.total - liste.items.length);

  return (
    <View style={styles.conteneur}>
      <View style={styles.segment} accessibilityRole="radiogroup">
        {(['MENAGE', 'ACHETEUR'] as const).map((t) => {
          const actif = type === t;
          return (
            <TouchableOpacity
              key={t}
              accessibilityRole="radio"
              accessibilityState={{ selected: actif }}
              onPress={() => choisirType(t)}
              style={[styles.segmentBtn, actif && styles.segmentBtnActif]}
            >
              <Text style={[styles.segmentTexte, actif && styles.segmentTexteActif]}>
                {t === 'MENAGE' ? 'Ménages' : 'Acheteurs'}
              </Text>
              <Text style={[styles.segmentAide, actif && styles.segmentTexteActif]}>
                {t === 'MENAGE' ? 'Distribution / vente agent' : 'Vente finale revendeur'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {valeur ? (
        <View style={styles.selection}>
          <Text style={styles.selectionTitre}>
            {valeur.type === 'ACHETEUR' ? 'Acheteur sélectionné' : 'Ménage sélectionné'}
          </Text>
          <Text style={styles.nom}>{valeur.nom}</Text>
          <Text style={styles.meta}>
            {[valeur.numero_serie && `Foyer ${valeur.numero_serie}`, valeur.telephone]
              .filter(Boolean)
              .join(' · ') || '—'}
          </Text>
        </View>
      ) : null}

      {!type || !libelles ? (
        <Text style={styles.muet}>
          Choisissez « Ménages » ou « Acheteurs » pour afficher la liste.
        </Text>
      ) : (
        <>
          <View style={styles.ligneRecherche}>
            <TextInput
              style={styles.input}
              value={saisie}
              onChangeText={setSaisie}
              placeholder={libelles.recherche}
              autoCorrect={false}
              accessibilityLabel={`Rechercher des ${libelles.pluriel}`}
            />
            <TouchableOpacity onPress={() => setActualisation((n) => n + 1)} style={styles.actualiser}>
              <Text style={styles.lien}>Actualiser</Text>
            </TouchableOpacity>
          </View>

          {!premierChargement && !erreur ? (
            <Text style={styles.compteur}>
              {liste.total === 0
                ? `0 ${libelles.pluriel}`
                : `${liste.items.length} affiché(s) sur ${liste.total} ${libelles.pluriel}`}
            </Text>
          ) : null}

          {erreur ? (
            <View style={styles.erreurBoite}>
              <Text style={styles.erreurTexte}>{erreur}</Text>
              <TouchableOpacity onPress={() => setActualisation((n) => n + 1)}>
                <Text style={styles.lien}>Réessayer</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {premierChargement ? (
            <SkeletonListe lignes={5} libelle={`Chargement des ${libelles.pluriel}`} />
          ) : liste.items.length === 0 && !erreur ? (
            <Text style={styles.muet}>
              {recherche ? 'Aucun résultat pour cette recherche.' : libelles.vide}
            </Text>
          ) : (
            <View style={styles.liste}>
              {liste.items.map((b) => {
                const actif = valeur?.id === b.id && valeur.type === b.type;
                const dernierSuivi = formaterDate(b.dernier_suivi);
                return (
                  <TouchableOpacity
                    key={`${b.type}-${b.id}`}
                    onPress={() => onChange(b)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: actif }}
                    style={[styles.item, actif && styles.itemActif]}
                  >
                    <View style={styles.itemEntete}>
                      <Text style={styles.nom} numberOfLines={1}>
                        {b.nom}
                      </Text>
                      <Text style={styles.badge}>{ORIGINES[b.origine]}</Text>
                    </View>
                    <Text style={styles.meta} numberOfLines={1}>
                      Foyer : {b.numero_serie ?? '—'}
                      {b.modele ? ` (${b.modele})` : ''}
                    </Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {[b.telephone, b.localite].filter(Boolean).join(' · ') || '—'}
                    </Text>
                    {b.revendeur ? (
                      <Text style={styles.meta} numberOfLines={1}>
                        Vendu par : {b.revendeur}
                      </Text>
                    ) : null}
                    <Text style={[styles.meta, dernierSuivi ? styles.dejaSuivi : null]}>
                      {dernierSuivi ? `Dernier suivi : ${dernierSuivi}` : 'Jamais suivi'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {suiteEnCours ? (
                <SkeletonListe lignes={2} libelle="Chargement de la tranche suivante" />
              ) : liste.aSuivre ? (
                <TouchableOpacity onPress={() => void chargerTrancheSuivante()} style={styles.suite}>
                  <Text style={styles.suiteTexte}>
                    Afficher {Math.min(TAILLE_TRANCHE, restants)} de plus ({restants} restant
                    {restants > 1 ? 's' : ''})
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  conteneur: { gap: 8 },
  segment: { flexDirection: 'row', gap: 8 },
  segmentBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  segmentBtnActif: { borderColor: '#2563EB', backgroundColor: '#2563EB' },
  segmentTexte: { fontSize: 14, fontWeight: '700', color: '#334155' },
  segmentAide: { fontSize: 10, color: '#64748B', marginTop: 2 },
  segmentTexteActif: { color: '#FFFFFF' },
  selection: { borderWidth: 1, borderColor: '#93C5FD', backgroundColor: '#EFF6FF', borderRadius: 10, padding: 10, gap: 2 },
  selectionTitre: { fontSize: 11, fontWeight: '700', color: '#1D4ED8', textTransform: 'uppercase' },
  ligneRecherche: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 14, backgroundColor: '#FFFFFF' },
  actualiser: { paddingVertical: 8 },
  lien: { color: '#2563EB', fontSize: 13, fontWeight: '600' },
  compteur: { fontSize: 12, color: '#475569' },
  muet: { fontSize: 13, color: '#64748B', fontStyle: 'italic' },
  erreurBoite: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5', borderWidth: 1, borderRadius: 8, padding: 10, gap: 4 },
  erreurTexte: { color: '#991B1B', fontSize: 13 },
  liste: { gap: 8 },
  item: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 10, gap: 2, backgroundColor: '#FFFFFF' },
  itemActif: { borderColor: '#2563EB', backgroundColor: '#EFF6FF' },
  itemEntete: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  nom: { flexShrink: 1, fontSize: 14, fontWeight: '700', color: '#0F172A' },
  badge: { fontSize: 10, fontWeight: '700', color: '#1E40AF', backgroundColor: '#DBEAFE', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  meta: { fontSize: 12, color: '#475569' },
  dejaSuivi: { color: '#15803D' },
  suite: { borderWidth: 1, borderStyle: 'dashed', borderColor: '#2563EB', borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  suiteTexte: { color: '#2563EB', fontSize: 13, fontWeight: '700' },
});
