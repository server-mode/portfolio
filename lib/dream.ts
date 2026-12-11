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

/** Fields that can be overridden for any item (built-in or user-added). */
export type DreamPatch = {
  name?: string;
  price?: string;
  tag?: string;
  link?: string;
  image?: string;
  text?: string;
};

export type DreamStore = {
  added: DreamStoreItem[];
  removed: string[];
  edits: Record<string, DreamPatch>;
};

export const EMPTY_DREAM_STORE: DreamStore = { added: [], removed: [], edits: {} };

const STORE_KEY = "hh-dream-v1";

export function loadDreamStore(): DreamStore {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return EMPTY_DREAM_STORE;
    const parsed = JSON.parse(raw) as Partial<DreamStore>;

    const edits: Record<string, DreamPatch> = {};
    if (parsed.edits && typeof parsed.edits === "object") {
      for (const [key, value] of Object.entries(parsed.edits)) {
        if (value && typeof value === "object") edits[key] = value as DreamPatch;
      }
    }

    return {
      added: Array.isArray(parsed.added) ? parsed.added.filter((item) => item && item.name) : [],
      removed: Array.isArray(parsed.removed)
        ? parsed.removed.filter((id): id is string => typeof id === "string")
        : [],
      edits,
    };
  } catch {
    return EMPTY_DREAM_STORE;
  }
}

/** Returns false when the browser refuses to store the data (quota). */
export function saveDreamStore(store: DreamStore): boolean {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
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

/**
 * Downscales an uploaded photo in the browser so it can live in localStorage:
 * max 1200px, JPEG ~0.82, retried smaller if the data URL is still heavy.
 */
export async function compressImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);

  const render = (maxSize: number, quality: number): string => {
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas-unavailable");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  };

  let dataUrl = render(1000, 0.78);
  if (dataUrl.length > 600_000) dataUrl = render(800, 0.68);
  bitmap.close?.();

  // Upstash free tier caps a REST request at ~1MB, so keep one photo well under it.
  if (dataUrl.length > 850_000) throw new Error("too-large");
  return dataUrl;
}
