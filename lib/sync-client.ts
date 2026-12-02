export type CollectionKey = "videos" | "resources" | "dream";

export type ServerSnapshot = {
  collections: Record<CollectionKey, unknown | null>;
  updatedAt: Record<CollectionKey, number>;
  stats?: { rows: number; bytes: number };
};

export type PushResult = {
  ok: boolean;
  error?: string;
  retryIn?: number;
  updatedAt?: Record<string, number>;
};

let cache: Promise<ServerSnapshot | null> | null = null;

export function fetchServerState(force = false): Promise<ServerSnapshot | null> {
  if (!force && cache) return cache;
  cache = fetch("/api/state", { cache: "no-store" })
    .then(async (response) => (response.ok ? ((await response.json()) as ServerSnapshot) : null))
    .catch(() => null);
  return cache;
}

export function clearServerCache(): void {
  cache = null;
}

export async function pushCollections(
  pin: string,
  collections: Partial<Record<CollectionKey, unknown>>,
): Promise<PushResult> {
  try {
    const response = await fetch("/api/state", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin, collections }),
    });
    const body = (await response.json()) as PushResult;
    clearServerCache();
    return body;
  } catch {
    return { ok: false, error: "network" };
  }
}

const PIN_KEY = "hh-sync-pin";

export function rememberPin(pin: string): void {
  try {
    window.sessionStorage.setItem(PIN_KEY, pin);
  } catch {
    /* private mode */
  }
}

export function rememberedPin(): string {
  try {
    return window.sessionStorage.getItem(PIN_KEY) ?? "";
  } catch {
    return "";
  }
}

/**
 * Called after every local edit: once the PIN has been entered in this tab,
 * changes go straight to the database without pressing "sync".
 */
export async function autoPush(collection: CollectionKey, data: unknown): Promise<void> {
  const pin = rememberedPin();
  if (pin.length !== 6) return;
  await pushCollections(pin, { [collection]: data });
}

/** Public sections call this when the browser has no local copy yet. */
export async function hydrateFromServer<T>(name: CollectionKey): Promise<T | null> {
  const snapshot = await fetchServerState();
  const value = snapshot?.collections?.[name];
  return value && typeof value === "object" ? (value as T) : null;
}
