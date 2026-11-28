export enum StatutTransfert {
  INITIE = 'initie',
  EN_TRANSIT = 'en_transit',
  RECEPTION_BROUILLON = 'reception_brouillon',
  VALIDE = 'valide',
  BLOQUE = 'bloque',
  ANOMALIE = 'anomalie',
}

/**
 * Transitions de statut autorisées par la machine à états du transfert.
 * Interdit les sauts d'étapes non autorisés.
 */
export const TRANSITIONS_TRANSFERT_AUTORISEES: Record<
  StatutTransfert,
  readonly StatutTransfert[]
> = {
  [StatutTransfert.INITIE]: [
    StatutTransfert.EN_TRANSIT,
    StatutTransfert.BLOQUE,
    StatutTransfert.ANOMALIE,
  ],
  [StatutTransfert.EN_TRANSIT]: [
    StatutTransfert.RECEPTION_BROUILLON,
    StatutTransfert.VALIDE,
    StatutTransfert.BLOQUE,
    StatutTransfert.ANOMALIE,
  ],
  [StatutTransfert.RECEPTION_BROUILLON]: [
    StatutTransfert.VALIDE,
    StatutTransfert.BLOQUE,
    StatutTransfert.ANOMALIE,
  ],
  [StatutTransfert.VALIDE]: [],
  [StatutTransfert.BLOQUE]: [
    StatutTransfert.EN_TRANSIT,
    StatutTransfert.RECEPTION_BROUILLON,
    StatutTransfert.ANOMALIE,
  ],
  [StatutTransfert.ANOMALIE]: [
    StatutTransfert.RECEPTION_BROUILLON,
    StatutTransfert.VALIDE,
    StatutTransfert.BLOQUE,
  ],
};

export function estTransitionTransfertAutorisee(
  statutActuel: StatutTransfert,
  prochainStatut: StatutTransfert,
): boolean {
  if (statutActuel === prochainStatut) {
    return true;
  }
  return TRANSITIONS_TRANSFERT_AUTORISEES[statutActuel].includes(prochainStatut);
}