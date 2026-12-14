import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { savApi, type InfosGarantieProduit } from '../../services/sav.api';

/** Délai avant vérification, pour ne pas interroger l'API à chaque frappe. */
const DELAI_VERIFICATION_MS = 600;

function formaterDate(valeur: string): string {
  const date = new Date(valeur);
  if (Number.isNaN(date.getTime())) return valeur;
  return date.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Vérifie automatiquement le numéro de série saisi et affiche le produit et
 * les informations de garantie récupérées en base.
 */
export function InfosGarantie({ numeroSerie }: { numeroSerie: string }) {
  const [infos, setInfos] = useState<InfosGarantieProduit | null>(null);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    const numero = numeroSerie.trim();
    setInfos(null);
    setErreur(null);
    if (numero.length < 3) {
      setChargement(false);
      return;
    }

    let actif = true;
    setChargement(true);
    const minuterie = setTimeout(() => {
      savApi
        .obtenirGarantieParNumeroSerie(numero)
        .then((resultat) => {
          if (actif) setInfos(resultat);
        })
        .catch((err: unknown) => {
          if (actif) {
            setErreur(
              err instanceof Error
                ? err.message
                : 'Vérification de la garantie impossible.',
            );
          }
        })
        .finally(() => {
          if (actif) setChargement(false);
        });
    }, DELAI_VERIFICATION_MS);

    return () => {
      actif = false;
      clearTimeout(minuterie);
    };
  }, [numeroSerie]);

  if (numeroSerie.trim().length < 3) return null;

  if (chargement) {
    return (
      <View style={[styles.box, styles.boxNeutre]}>
        <ActivityIndicator size="small" />
        <Text style={styles.texteNeutre}>Vérification de la garantie…</Text>
      </View>
    );
  }

  if (erreur) {
    return (
      <View style={[styles.box, styles.boxErreur]}>
        <Text style={styles.texteErreur}>{erreur}</Text>
      </View>
    );
  }

  if (!infos) return null;

  const { produit, garantie } = infos;
  const active = garantie?.statut === 'actif';
  const beneficiaire =
    garantie?.beneficiaire?.anarana_sy_fanampiny_loham_pianakaviana ||
    garantie?.beneficiaire?.nom_chef_menage ||
    null;

  return (
    <View
      style={[
        styles.box,
        !garantie ? styles.boxNeutre : active ? styles.boxActive : styles.boxExpiree,
      ]}
    >
      <Text style={styles.titre}>
        Produit {produit.numero_serie}
        {produit.modele ? ` — ${produit.modele}` : ''}
      </Text>
      {!garantie ? (
        <Text style={styles.texteNeutre}>
          {infos.rebute
            ? 'Produit mis au rebut : plus de suivi de garantie.'
            : infos.retourne
              ? 'Produit retourné : garantie effacée jusqu’à sa prochaine distribution ou vente.'
              : 'Aucune garantie activée pour ce produit.'}
        </Text>
      ) : (
        <>
          <Text style={active ? styles.statutActif : styles.statutExpire}>
            Garantie {active ? 'active' : 'expirée'} ·{' '}
            {Math.round(garantie.pourcentage_restant)} % restant
          </Text>
          <Text style={styles.ligne}>
            Activée le {formaterDate(garantie.date_activation)} · expire le{' '}
            {formaterDate(garantie.date_expiration)}
          </Text>
          {beneficiaire ? (
            <Text style={styles.ligne}>Bénéficiaire : {beneficiaire}</Text>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 8, padding: 10, gap: 3 },
  boxNeutre: { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' },
  boxActive: { backgroundColor: '#ECFDF5', borderColor: '#6EE7B7' },
  boxExpiree: { backgroundColor: '#FFFBEB', borderColor: '#FCD34D' },
  boxErreur: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' },
  titre: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  statutActif: { fontSize: 13, fontWeight: '700', color: '#047857' },
  statutExpire: { fontSize: 13, fontWeight: '700', color: '#B45309' },
  ligne: { fontSize: 12, color: '#475569' },
  texteNeutre: { fontSize: 12, color: '#475569' },
  texteErreur: { fontSize: 12, color: '#991B1B' },
});
