/**
 * Implémentation web de la file de distributions.
 *
 * `expo-sqlite` dépend d'un fichier WASM qui n'est pas résolu par Metro pour la
 * plateforme web. Ce module `.web.ts` remplace `offline-db.ts` uniquement sur le
 * web et stocke la file dans `localStorage`, ce qui permet au bundle web de
 * fonctionner sans la base SQLite native.
 */

export interface DistributionQueueEntry<T = unknown> {
  id: string;
  payload: T;
  createdAt: string;
  attempts: number;
}

interface LigneStockee<T = unknown> {
  id: string;
  payload: T;
  created_at: string;
  attempts: number;
}

interface StockageLocal {
  getItem(cle: string): string | null;
  setItem(cle: string, valeur: string): void;
}

const CLE_STOCKAGE = 'phaos_trace_distribution_queue';

let memoire: LigneStockee[] = [];

function stockageLocal(): StockageLocal | null {
  try {
    return (globalThis as { localStorage?: StockageLocal }).localStorage ?? null;
  } catch {
    return null;
  }
}

function lireLignes<T>(): LigneStockee<T>[] {
  const stockage = stockageLocal();
  if (!stockage) return memoire as LigneStockee<T>[];
  try {
    const brut = stockage.getItem(CLE_STOCKAGE);
    return brut ? (JSON.parse(brut) as LigneStockee<T>[]) : [];
  } catch {
    return [];
  }
}

function ecrireLignes<T>(lignes: LigneStockee<T>[]): void {
  const stockage = stockageLocal();
  if (!stockage) {
    memoire = lignes;
    return;
  }
  stockage.setItem(CLE_STOCKAGE, JSON.stringify(lignes));
}

export async function ajouterDistributionEnFile<T>(
  id: string,
  payload: T,
): Promise<void> {
  const lignes = lireLignes<T>().filter((ligne) => ligne.id !== id);
  lignes.push({
    id,
    payload,
    created_at: new Date().toISOString(),
    attempts: 0,
  });
  ecrireLignes(lignes);
}

export async function listerDistributionsEnAttente<T>(): Promise<
  Array<DistributionQueueEntry<T>>
> {
  return lireLignes<T>()
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((ligne) => ({
      id: ligne.id,
      payload: ligne.payload,
      createdAt: ligne.created_at,
      attempts: ligne.attempts,
    }));
}

export async function supprimerDistributionDeLaFile(id: string): Promise<void> {
  ecrireLignes(lireLignes().filter((ligne) => ligne.id !== id));
}

export async function incrementerTentativeDistribution(id: string): Promise<void> {
  ecrireLignes(
    lireLignes().map((ligne) =>
      ligne.id === id ? { ...ligne, attempts: ligne.attempts + 1 } : ligne,
    ),
  );
}

export async function compterDistributionsEnAttente(): Promise<number> {
  return lireLignes().length;
}
