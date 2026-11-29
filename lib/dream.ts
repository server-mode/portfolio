export type DreamStoreItem = {
  id: string;
  name: string;
  price: string;
  tag: string;
  link: string;
  image: string;
  note: string;
  addedAt: number;
};

export type DreamStore = { added: DreamStoreItem[]; removed: string[] };

export const EMPTY_DREAM_STORE: DreamStore = { added: [], removed: [] };

const STORE_KEY = "hh-dream-v1";

export function loadDreamStore(): DreamStore {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return EMPTY_DREAM_STORE;
    const parsed = JSON.parse(raw) as Partial<DreamStore>;
    return {
      added: Array.isArray(parsed.added) ? parsed.added.filter((item) => item && item.name) : [],
      removed: Array.isArray(parsed.removed)
        ? parsed.removed.filter((id): id is string => typeof id === "string")
        : [],
    };
  } catch {
    return EMPTY_DREAM_STORE;
  }
}

export function saveDreamStore(store: DreamStore): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    /* storage blocked */
  }
}

export function normalizeLink(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
