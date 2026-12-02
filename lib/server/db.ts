import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";

export type CollectionName = "videos" | "resources" | "dream";

export const COLLECTIONS: CollectionName[] = ["videos", "resources", "dream"];

export type ServerState = {
  collections: Record<CollectionName, unknown | null>;
  updatedAt: Record<CollectionName, number>;
};

let database: DatabaseSync | null = null;

function getDb(): DatabaseSync {
  if (database) return database;

  const directory = path.join(process.cwd(), "data");
  mkdirSync(directory, { recursive: true });

  database = new DatabaseSync(path.join(directory, "portfolio.db"));
  database.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS state (
      collection TEXT PRIMARY KEY,
      data       TEXT    NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  return database;
}

export function readState(): ServerState {
  const db = getDb();
  const rows = db.prepare("SELECT collection, data, updated_at FROM state").all() as Array<{
    collection: string;
    data: string;
    updated_at: number;
  }>;

  const collections = { videos: null, resources: null, dream: null } as Record<
    CollectionName,
    unknown | null
  >;
  const updatedAt = { videos: 0, resources: 0, dream: 0 } as Record<CollectionName, number>;

  for (const row of rows) {
    if (!COLLECTIONS.includes(row.collection as CollectionName)) continue;
    const name = row.collection as CollectionName;
    try {
      collections[name] = JSON.parse(row.data);
      updatedAt[name] = row.updated_at;
    } catch {
      /* skip corrupt row */
    }
  }

  return { collections, updatedAt };
}

export function writeState(collection: CollectionName, data: unknown): number {
  const db = getDb();
  const now = Date.now();
  db.prepare(
    `INSERT INTO state (collection, data, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(collection) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
  ).run(collection, JSON.stringify(data), now);
  return now;
}

export function stats(): { rows: number; bytes: number } {
  const db = getDb();
  const row = db
    .prepare("SELECT COUNT(*) AS rows, COALESCE(SUM(LENGTH(data)), 0) AS bytes FROM state")
    .get() as { rows: number; bytes: number };
  return { rows: Number(row.rows), bytes: Number(row.bytes) };
}
