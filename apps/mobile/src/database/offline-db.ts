import * as SQLite from 'expo-sqlite';

export interface DistributionQueueEntry<T = unknown> {
  id: string;
  payload: T;
  createdAt: string;
  attempts: number;
}

let databasePromise: Promise<SQLite.SQLiteDatabase> | undefined;

async function database(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = (async () => {
      const db = await SQLite.openDatabaseAsync('phaos_trace_offline.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS distribution_queue (
          id TEXT PRIMARY KEY NOT NULL,
          payload TEXT NOT NULL,
          created_at TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_distribution_queue_created_at
          ON distribution_queue(created_at);
      `);
      return db;
    })();
  }
  return databasePromise;
}

export async function ajouterDistributionEnFile<T>(id: string, payload: T): Promise<void> {
  const db = await database();
  await db.runAsync(
    'INSERT INTO distribution_queue (id, payload, created_at, attempts) VALUES (?, ?, ?, 0)',
    id,
    JSON.stringify(payload),
    new Date().toISOString(),
  );
}

export async function listerDistributionsEnAttente<T>(): Promise<Array<DistributionQueueEntry<T>>> {
  const db = await database();
  const rows = await db.getAllAsync<{ id: string; payload: string; created_at: string; attempts: number }>(
    'SELECT id, payload, created_at, attempts FROM distribution_queue ORDER BY created_at ASC',
  );
  return rows.map((row) => ({
    id: row.id,
    payload: JSON.parse(row.payload) as T,
    createdAt: row.created_at,
    attempts: row.attempts,
  }));
}

export async function supprimerDistributionDeLaFile(id: string): Promise<void> {
  const db = await database();
  await db.runAsync('DELETE FROM distribution_queue WHERE id = ?', id);
}

export async function incrementerTentativeDistribution(id: string): Promise<void> {
  const db = await database();
  await db.runAsync('UPDATE distribution_queue SET attempts = attempts + 1 WHERE id = ?', id);
}

export async function compterDistributionsEnAttente(): Promise<number> {
  const db = await database();
  const row = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM distribution_queue');
  return row?.count ?? 0;
}
