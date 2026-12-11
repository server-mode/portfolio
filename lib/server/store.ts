import { COLLECTIONS, readState as readSqlite, stats as sqliteStats, writeState as writeSqlite, type CollectionName, type ServerState } from "./db";
import { kvMget, kvSet, remoteConfigured } from "./kv";

export { COLLECTIONS };
export type { CollectionName, ServerState };

const KEY = (collection: CollectionName) => `state:${collection}`;

type Stored = { data: unknown; updatedAt: number };

export type Backend = "upstash" | "sqlite";

export type ReadResult = ServerState & {
  backend: Backend;
  stats: { rows: number; bytes: number };
};

function emptyState(): ServerState {
  return {
    collections: { videos: null, resources: null, dream: null },
    updatedAt: { videos: 0, resources: 0, dream: 0 },
  };
}

/** Reads all three collections from whichever backend is configured. */
export async function readState(): Promise<ReadResult> {
  if (remoteConfigured()) {
    const values = await kvMget(COLLECTIONS.map(KEY));
    const state = emptyState();
    let rows = 0;
    let bytes = 0;

    values.forEach((raw, index) => {
      const name = COLLECTIONS[index];
      if (!raw) return;
      bytes += raw.length;
      try {
        const parsed = JSON.parse(raw) as Stored;
        state.collections[name] = parsed.data ?? null;
        state.updatedAt[name] = Number(parsed.updatedAt ?? 0);
        rows += 1;
      } catch {
        /* ignore corrupt value */
      }
    });

    return { ...state, backend: "upstash", stats: { rows, bytes } };
  }

  return { ...readSqlite(), backend: "sqlite", stats: sqliteStats() };
}

export async function writeState(collection: CollectionName, data: unknown): Promise<number> {
  const updatedAt = Date.now();

  if (remoteConfigured()) {
    const payload: Stored = { data, updatedAt };
    await kvSet(KEY(collection), JSON.stringify(payload));
    return updatedAt;
  }

  return writeSqlite(collection, data);
}

export function backendName(): Backend {
  return remoteConfigured() ? "upstash" : "sqlite";
}
