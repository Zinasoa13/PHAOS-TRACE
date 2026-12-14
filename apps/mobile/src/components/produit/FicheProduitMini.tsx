import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { produitsApi, type Produit } from '../../services/produits.api';

/** Délai avant recherche, pour ne pas interroger l'API à chaque frappe. */
const DELAI_RECHERCHE_MS = 500;

const LIBELLES_STOCK: Record<string, string> = {
  en_attente: 'En attente',
  en_stock: 'En stock',
  bloque: 'Bloqué',
  distribue: 'Distribué / vendu',
  sous_garantie: 'Sous garantie',
  reforme: 'Réformé',
};

const cache = new Map<string, Promise<Produit | null>>();

/** Recherche exacte par numéro de série (tous statuts confondus). */
function chercherProduit(numeroSerie: string): Promise<Produit | null> {
  const cle = numeroSerie.toLocaleLowerCase();
  const existant = cache.get(cle);
  if (existant) return existant;
  const promesse = produitsApi
    .rechercher(numeroSerie, 'numero_serie')
    .then(
      (produits) =>
        produits.find((p) => p.numero_serie.toLocaleLowerCase() === cle) ?? null,
    )
    .catch((erreur: unknown) => {
      cache.delete(cle);
      const message = erreur instanceof Error ? erreur.message : '';
      if (/non trouv/i.test(message)) return null;
      throw erreur;
    });
  cache.set(cle, promesse);
  // Le cache ne sert qu'à éviter les appels répétés pendant la saisie.
  setTimeout(() => cache.delete(cle), 30_000);
  return promesse;
}

interface FicheProduitMiniProps {
  numeroSerie: string;
  /** Avertissement métier éventuel (ex. foyer déjà vendu). */
  avertissement?: (produit: Produit) => string | null;
}

/**
 * Petite fiche affichée sous le champ « numéro de série » dès que le produit
 * est reconnu (après un scan ou une saisie).
 */
export function FicheProduitMini({ numeroSerie, avertissement }: FicheProduitMiniProps) {
  const numero = numeroSerie.trim();
  const [produit, setProduit] = useState<Produit | null>(null);
  const [etat, setEtat] = useState<'vide' | 'chargement' | 'trouve' | 'absent' | 'erreur'>('vide');
  const [erreur, setErreur] = useState('');

  useEffect(() => {
    setProduit(null);
    setErreur('');
    if (numero.length < 3) {
      setEtat('vide');
      return;
    }
    let actif = true;
    setEtat('chargement');
    const minuterie = setTimeout(() => {
      chercherProduit(numero)
        .then((resultat) => {
          if (!actif) return;
          setProduit(resultat);
          setEtat(resultat ? 'trouve' : 'absent');
        })
        .catch((e: unknown) => {
          if (!actif) return;
          setErreur(e instanceof Error ? e.message : 'Vérification impossible.');
          setEtat('erreur');
        });
    }, DELAI_RECHERCHE_MS);
    return () => {
      actif = false;
      clearTimeout(minuterie);
    };
  }, [numero]);

  if (etat === 'vide') return null;

  if (etat === 'chargement') {
    return (
      <View style={[styles.carte, styles.neutre]}>
        <ActivityIndicator size="small" />
        <Text style={styles.texteNeutre}>Vérification du produit {numero}…</Text>
      </View>
    );
  }

  if (etat === 'absent' || etat === 'erreur' || !produit) {
    return (
      <View style={[styles.carte, styles.erreur]}>
        <Text style={styles.texteErreur}>
          {etat === 'erreur'
            ? `${numero} : ${erreur}`
            : `Aucun produit ne correspond au numéro de série « ${numero} ».`}
        </Text>
      </View>
    );
  }

  const alerte = avertissement?.(produit) ?? null;
  const statutStock = produit.statut_stock
    ? LIBELLES_STOCK[produit.statut_stock] ?? produit.statut_stock
    : null;

  return (
    <View style={[styles.carte, alerte ? styles.alerte : styles.ok]}>
      <View style={styles.entete}>
        <Text style={styles.numero}>{produit.numero_serie}</Text>
        <Text style={styles.coche}>{alerte ? '⚠' : '✓ Produit reconnu'}</Text>
      </View>
      <Text style={styles.ligne}>
        <Text style={styles.libelle}>Modèle : </Text>
        {produit.modele || 'Non renseigné'}
      </Text>
      {!!(produit.reference_lot || produit.lotProduit?.code_lot) && (
        <Text style={styles.ligne}>
          <Text style={styles.libelle}>Lot : </Text>
          {produit.reference_lot || produit.lotProduit?.code_lot}
        </Text>
      )}
      {!!statutStock && (
        <Text style={styles.ligne}>
          <Text style={styles.libelle}>Stock : </Text>
          {statutStock}
        </Text>
      )}
      {!!produit.codeQr?.statut && (
        <Text style={styles.ligne}>
          <Text style={styles.libelle}>QR code : </Text>
          {produit.codeQr.statut}
        </Text>
      )}
      {alerte ? <Text style={styles.texteAlerte}>{alerte}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  carte: { borderRadius: 10, borderWidth: 1, padding: 10, gap: 3, marginTop: 6 },
  neutre: {
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ok: { borderColor: '#86EFAC', backgroundColor: '#F0FDF4' },
  alerte: { borderColor: '#FCD34D', backgroundColor: '#FFFBEB' },
  erreur: { borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' },
  entete: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  numero: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  coche: { fontSize: 12, fontWeight: '700', color: '#15803D' },
  ligne: { fontSize: 13, color: '#0F172A' },
  libelle: { color: '#64748B', fontWeight: '600' },
  texteNeutre: { fontSize: 13, color: '#475569' },
  texteErreur: { fontSize: 13, color: '#B91C1C' },
  texteAlerte: { fontSize: 12, color: '#92400E', fontWeight: '600', marginTop: 2 },
});
